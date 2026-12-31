import { afterAll, afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

vi.unmock('@/lib/tenant');

import { prisma } from '../../lib/db';
import { sendDueNotifications, sendScheduledNotifications } from '../../lib/push/notify';
import type { PushSender } from '../../lib/push/send';
import { runAsOrganization } from '../../lib/tenant';
import { filterQueue } from '../../lib/today';
import { getTodayQueue } from '../../lib/today-queue';

// Wednesday, 10 March 2027. São Paulo is three hours behind UTC.
const at = (time: string, day = '2027-03-10') => new Date(`${day}T${time}:00-03:00`);
const companies = ['arvello', 'nt-outra'] as const;
type Sent = { endpoint: string; title: string; body: string; url: string; tag: string; ttl: number };
let sent: Sent[] = [];
/** Reads and writes of the test itself, as the primary company. */
const here = <T>(work: () => Promise<T>) => runAsOrganization('arvello', work);
let answer: Awaited<ReturnType<PushSender>> = 'sent';
const send: PushSender = async ({ endpoint }, message, { ttl }) => {
  sent.push({ endpoint: endpoint.split('/').at(-1)!, ...message, ttl });
  return answer;
};
const to = (device: string) => sent.filter((message) => message.endpoint === device);

async function person(id: string, company: string, preferences: { followUp?: boolean; morning?: boolean; darwin?: boolean } = {}, devices = [id]) {
  await runAsOrganization(company, async () => {
    await prisma.memberProfile.create({ data: { id, name: id, email: `${id}@atelier.test`, role: 'SELLER' } });
    await prisma.notificationPreference.create({ data: { memberId: id, ...preferences } });
    for (const device of devices) {
      await prisma.pushSubscription.create({ data: { memberId: id, deviceId: device, endpoint: `https://fcm.googleapis.com/fcm/send/${device}`, p256dh: 'p', auth: 'a', seenAt: at('09:00') } });
    }
  });
}

function lead(company: string, name: string, followUp?: { owner: string; due: Date }) {
  return runAsOrganization(company, () => prisma.lead.create({
    data: {
      osmId: `nt/${name}`, name, stage: 'FOLLOW_UP', stageEnteredAt: at('09:00', '2027-03-09'), phone: '(21) 98888-7777', saleValue: 999,
      ...(followUp ? { followUps: { create: { ownerId: followUp.owner, dueDate: followUp.due, note: 'Anotação secreta' } } } : {})
    }
  }));
}

async function campaign(company: string, key: string, status: 'RUNNING' | 'COMPLETED', companiesFound: number, updatedAt = at('08:00')) {
  await runAsOrganization(company, async () => {
    const created = await prisma.researchCampaign.create({
      data: { ownerId: 'team', idempotencyKey: key, requestFingerprint: key, name: 'Pesquisa', niche: 'padaria', region: 'Niterói, RJ', criteria: {}, checkpoint: {}, status, updatedAt }
    });
    for (let index = 0; index < companiesFound; index++) {
      await prisma.researchCampaignCandidate.create({
        data: { campaign: { connect: { id: created.id } }, candidate: { create: { organizationId: company, source: 'OVERTURE', externalId: `${company}:${key}:${index}`, name: `Padaria ${index}`, normalizedName: `padaria ${index}`, identityFingerprint: `${company}:${key}:${index}`, category: 'padaria' } } }
      });
    }
  });
}

async function clean() {
  for (const company of companies) {
    await runAsOrganization(company, async () => {
      await prisma.researchCampaign.deleteMany();
      await prisma.prospectCandidate.deleteMany();
      await prisma.lead.deleteMany();
      await prisma.memberProfile.deleteMany();
    });
  }
  await prisma.organization.deleteMany({ where: { id: 'nt-outra' } });
  await prisma.organization.updateMany({ where: { id: 'arvello' }, data: { onboardedAt: null } });
}

beforeEach(async () => {
  vi.stubEnv('VAPID_PUBLIC_KEY', 'chave-publica-de-teste');
  vi.stubEnv('VAPID_PRIVATE_KEY', 'chave-privada-de-teste');
  vi.stubEnv('VAPID_SUBJECT', 'mailto:teste@atelier.test');
  await clean();
  await prisma.organization.upsert({ where: { id: 'arvello' }, create: { id: 'arvello', name: 'Arvello', inviteToken: 'nt-a', onboardedAt: at('09:00') }, update: { name: 'Arvello', onboardedAt: at('09:00') } });
  await prisma.organization.create({ data: { id: 'nt-outra', name: 'Outra Empresa', inviteToken: 'nt-b', onboardedAt: at('09:00') } });
  sent = [];
  answer = 'sent';
}, 30_000);
afterEach(() => vi.restoreAllMocks());
afterAll(clean);

describe('retorno vencido', () => {
  beforeEach(async () => {
    await person('nt-ana', 'arvello', { followUp: true });
    await person('nt-bia', 'arvello', { followUp: true });
    await person('nt-outro', 'nt-outra', { followUp: true });
    await lead('arvello', 'Cliente Um', { owner: 'nt-ana', due: at('09:30') });
    await lead('arvello', 'Cliente Dois', { owner: 'nt-ana', due: at('15:00', '2027-03-09') });
    await lead('arvello', 'Ainda não', { owner: 'nt-ana', due: at('18:00') });
  });

  test('reaches only its owner, grouped, with no name, phone, value or note', async () => {
    await sendDueNotifications(at('10:00'), send);

    expect(sent).toEqual([{ endpoint: 'nt-ana', title: '2 retornos vencidos', body: 'Arvello. Toque para ver.', url: '/avisos/abrir?conta=nt-ana&para=hoje', tag: 'nt-ana:followUp', ttl: 11 * 3600 }]);
  });

  test('a single one opens its company', async () => {
    const only = await lead('arvello', 'Da Bia', { owner: 'nt-bia', due: at('09:00') });
    await sendDueNotifications(at('10:00'), send);
    expect(to('nt-bia')).toMatchObject([{ title: 'Retorno vencido', url: `/avisos/abrir?conta=nt-bia&para=empresa&item=${only.id}` }]);
  });

  test('is told once, also when two runs happen at the same time', async () => {
    await Promise.all([sendDueNotifications(at('10:00'), send), sendDueNotifications(at('10:00'), send)]);
    await sendDueNotifications(at('11:00'), send);
    expect(to('nt-ana')).toHaveLength(1);
  });

  test('a new one later is told again, counting what is still open', async () => {
    await sendDueNotifications(at('10:00'), send);
    await sendDueNotifications(at('18:30'), send);
    expect(to('nt-ana').map((message) => message.title)).toEqual(['2 retornos vencidos', '3 retornos vencidos']);
  });

  const returnTask = (company: string, owner: string, due: Date, effectKey: string | null) => here(async () => {
    const { id } = await lead('arvello', company);
    await prisma.crmTask.create({ data: { leadId: id, title: 'Retornar', type: 'PHONE', dueDate: due, assigneeId: owner, createdById: owner, updatedById: owner, effectKey } });
    return id;
  });

  test('a return marked in "Como foi?" is told too, once; other tasks are not', async () => {
    const id = await returnTask('Marcado', 'nt-bia', at('09:00'), 'contact-return:nt-1');
    await returnTask('Tarefa comum', 'nt-bia', at('09:00'), null);
    await returnTask('Mais tarde', 'nt-bia', at('18:00'), 'contact-return:nt-2');
    await sendDueNotifications(at('10:00'), send);
    await sendDueNotifications(at('11:00'), send);
    expect(to('nt-bia')).toMatchObject([{ title: 'Retorno vencido', url: `/avisos/abrir?conta=nt-bia&para=empresa&item=${id}` }]);
  });

  test('a company with a follow-up and a marked return counts once', async () => {
    const { id } = await lead('arvello', 'Duas marcas', { owner: 'nt-bia', due: at('09:00') });
    await here(() => prisma.crmTask.create({ data: { leadId: id, title: 'Retornar', type: 'PHONE', dueDate: at('09:00'), assigneeId: 'nt-bia', createdById: 'nt-bia', updatedById: 'nt-bia', effectKey: 'contact-return:nt-3' } }));
    await sendDueNotifications(at('10:00'), send);
    expect(to('nt-bia').map((message) => message.title)).toEqual(['Retorno vencido']);
  });

  test('nothing between 21h and 7h; what fell due at night goes in the morning', async () => {
    for (const time of ['21:00', '23:59', '00:30', '06:59']) await sendDueNotifications(at(time, '2027-03-11'), send);
    expect(sent).toEqual([]);
    await sendDueNotifications(at('07:00', '2027-03-11'), send);
    expect(to('nt-ana')).toMatchObject([{ title: '3 retornos vencidos', ttl: 14 * 3600 }]);
  });

  test('nothing for who did not ask, was removed, changed password or has not opened the system for a month', async () => {
    await lead('arvello', 'Da Bia', { owner: 'nt-bia', due: at('09:00') });
    await here(() => prisma.notificationPreference.update({ where: { memberId: 'nt-ana' }, data: { followUp: false } }));
    for (const change of [{ removedAt: at('09:00') }, { passwordStamp: 'nova' }]) {
      await here(() => prisma.memberProfile.update({ where: { id: 'nt-bia' }, data: { removedAt: null, passwordStamp: null, ...change } }));
      await sendDueNotifications(at('10:00'), send);
    }
    await here(() => prisma.memberProfile.update({ where: { id: 'nt-bia' }, data: { removedAt: null, passwordStamp: null } }));
    await here(() => prisma.pushSubscription.updateMany({ where: { memberId: 'nt-bia' }, data: { seenAt: at('09:00', '2027-02-01') } }));
    await sendDueNotifications(at('10:00'), send);
    expect(sent).toEqual([]);
  });

  test('a company never receives anything of another', async () => {
    await lead('nt-outra', 'Só da outra', { owner: 'nt-outro', due: at('09:00') });
    // Even a return of the other company naming this person counts for nothing.
    await lead('nt-outra', 'Trocado', { owner: 'nt-ana', due: at('09:00') });
    await sendDueNotifications(at('10:00'), send);
    expect(to('nt-ana')).toMatchObject([{ title: '2 retornos vencidos', body: 'Arvello. Toque para ver.' }]);
    expect(to('nt-outro')).toMatchObject([{ title: 'Retorno vencido', body: 'Outra Empresa. Toque para ver.' }]);
    expect(sent).toHaveLength(2);
  });

  test('goes to every device; a refused address is erased and a server error is tried again', async () => {
    await here(() => prisma.pushSubscription.create({ data: { memberId: 'nt-ana', deviceId: 'velho', endpoint: 'https://fcm.googleapis.com/fcm/send/velho', p256dh: 'p', auth: 'a', seenAt: at('09:00') } }));
    const gone: PushSender = async (device, message, options) => { await send(device, message, options); return device.endpoint.endsWith('velho') ? 'gone' : 'rejected'; };
    await sendDueNotifications(at('10:00'), gone);
    expect(sent.map((message) => message.endpoint).sort()).toEqual(['nt-ana', 'velho']);
    expect((await here(() => prisma.pushSubscription.findMany({ where: { memberId: 'nt-ana' } }))).map((row) => row.deviceId)).toEqual(['nt-ana']);
    sent = [];
    await sendDueNotifications(at('11:00'), send);
    expect(to('nt-ana')).toHaveLength(1);
  });

  test('a failure while sending does not break the run, and is not repeated blindly', async () => {
    vi.spyOn(console, 'error').mockImplementation(() => {});
    await expect(sendDueNotifications(at('10:00'), async () => { throw new Error('offline'); })).resolves.toBeUndefined();
    await sendDueNotifications(at('11:00'), send);
    expect(sent).toEqual([]);
  });

  test('the scheduled call needs the secret of the scheduler', async () => {
    vi.stubEnv('CRON_SECRET', 'segredo');
    await sendScheduledNotifications(new Request('http://localhost', { headers: { authorization: 'Bearer outro' } }));
    expect(await here(() => prisma.notificationDelivery.count())).toBe(0);
  });

  test('without the keys nothing is read or sent', async () => {
    vi.stubEnv('VAPID_PUBLIC_KEY', '');
    await sendDueNotifications(at('10:00'), send);
    expect(sent).toEqual([]);
    expect(await here(() => prisma.notificationDelivery.count())).toBe(0);
  });
});

describe('resumo da manhã', () => {
  beforeEach(async () => {
    await person('nt-ana', 'arvello', { morning: true });
    await person('nt-bia', 'arvello', { morning: true });
    await person('nt-outro', 'nt-outra', { morning: true });
    await lead('arvello', 'Da Ana', { owner: 'nt-ana', due: at('14:00') });
    await lead('arvello', 'Da Ana também', { owner: 'nt-ana', due: at('09:00', '2027-03-08') });
    // Stalled with nobody in charge: it is the team's.
    await runAsOrganization('arvello', () => prisma.lead.create({ data: { osmId: 'nt/sem-dono', name: 'Sem dono', stage: 'IN_CONVERSATION', stageEnteredAt: at('09:00', '2027-03-01') } }));
  });

  test('says the same numbers as Hoje, once a day, from 8h to 12h', async () => {
    await sendDueNotifications(at('07:30'), send);
    expect(sent).toEqual([]);
    await sendDueNotifications(at('08:10'), send);
    await sendDueNotifications(at('09:10'), send);

    const { items } = await runAsOrganization('arvello', () => getTodayQueue(at('08:10')));
    expect(filterQueue(items, 'mine', 'nt-ana')).toHaveLength(2);
    expect(to('nt-ana')).toEqual([{ endpoint: 'nt-ana', title: 'Resumo da manhã', body: 'Arvello: 2 empresas suas em Hoje. 1 empresa da equipe sem responsável.', url: '/avisos/abrir?conta=nt-ana&para=hoje', tag: 'nt-ana:morning', ttl: expect.any(Number) }]);
    expect(to('nt-bia')).toMatchObject([{ body: 'Arvello: 1 empresa da equipe sem responsável.' }]);
    // Nothing to say in the other company: no notice at all.
    expect(to('nt-outro')).toEqual([]);
  });

  test('is not sent in the afternoon', async () => {
    await sendDueNotifications(at('12:00'), send);
    expect(sent).toEqual([]);
  });
});

describe('lista do Darwin pronta', () => {
  beforeEach(async () => {
    await person('nt-ana', 'arvello', { darwin: true });
    await person('nt-outro', 'nt-outra', { darwin: true });
  });

  test('waits until every search of the day ended, then tells once', async () => {
    await campaign('arvello', 'autonomous:2027-03-10', 'COMPLETED', 3);
    await campaign('arvello', 'autonomous:2027-03-10:2', 'RUNNING', 1);
    await sendDueNotifications(at('10:00'), send);
    expect(sent).toEqual([]);

    await runAsOrganization('arvello', () => prisma.researchCampaign.updateMany({ data: { status: 'COMPLETED', updatedAt: at('10:30') } }));
    await sendDueNotifications(at('11:00'), send);
    await sendDueNotifications(at('12:00'), send);
    expect(sent).toEqual([{ endpoint: 'nt-ana', title: 'Lista do Darwin pronta', body: 'Arvello: 4 empresas para ver.', url: '/avisos/abrir?conta=nt-ana&para=darwin', tag: 'nt-ana:darwin', ttl: expect.any(Number) }]);
  });

  test('a short list being taken up again does not hold the notice', async () => {
    await campaign('arvello', 'autonomous:2027-03-10', 'RUNNING', 2);
    await runAsOrganization('arvello', () => prisma.researchCampaign.updateMany({ data: { checkpoint: { resumeRounds: 1 } } }));
    await sendDueNotifications(at('10:00'), send);
    expect(sent).toHaveLength(1);
  });

  test('a list finished during the night is told in the morning; an older one never', async () => {
    await campaign('arvello', 'autonomous:2027-03-09', 'COMPLETED', 2, at('23:30', '2027-03-09'));
    await campaign('nt-outra', 'autonomous:2027-03-09', 'COMPLETED', 2, at('15:00', '2027-03-09'));
    await sendDueNotifications(at('07:10'), send);
    expect(sent.map((message) => message.endpoint)).toEqual(['nt-ana']);
  });

  test('an empty list says nothing', async () => {
    await campaign('arvello', 'autonomous:2027-03-10', 'COMPLETED', 0);
    await sendDueNotifications(at('10:00'), send);
    expect(sent).toEqual([]);
  });
});
