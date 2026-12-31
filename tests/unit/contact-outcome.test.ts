import { randomUUID } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

// Authentication is the only boundary replaced; everything else runs on the isolated PostgreSQL DB.
const session = vi.hoisted(() => ({ id: 'contact-member' }));
vi.mock('../../lib/auth', () => ({ getCurrentUser: async () => session }));
import { POST as register } from '../../app/api/contacts/route';
import { DELETE as undo } from '../../app/api/contacts/[id]/route';
import { POST as markApproached } from '../../app/api/leads/route';
import { getApproachEvents } from '../../lib/approach-events';
import { processLeadLifecycle, type LifecycleDatabase } from '../../lib/process-lead-lifecycle';
import { prisma, unscopedPrisma } from '../../lib/db';

// Friday, 14 August 2026, 15:00 in São Paulo.
const friday = new Date('2026-08-14T18:00:00.000Z');
const leadIds: string[] = [];

beforeEach(() => { vi.useFakeTimers({ toFake: ['Date'] }); vi.setSystemTime(friday); });
afterEach(async () => {
  vi.useRealTimers();
  session.id = 'contact-member';
  await prisma.lead.deleteMany({ where: { OR: [{ id: { in: leadIds.splice(0) } }, { osmId: { startsWith: 'contact-' } }] } });
  await prisma.prospectCandidate.deleteMany({ where: { externalId: { startsWith: 'contact-' } } });
});

async function lead(data: Record<string, unknown> = {}) {
  const created = await prisma.lead.create({ data: { osmId: `contact-${randomUUID()}`, name: 'Padaria', stage: 'CONTACTED', ...data } });
  leadIds.push(created.id);
  return created;
}
async function answer(target: unknown, outcome: string, extra: Record<string, unknown> = {}) {
  const requestId = (extra.requestId as string) ?? randomUUID();
  const response = await register(new Request('http://localhost/api/contacts', {
    method: 'POST', body: JSON.stringify({ channel: 'WHATSAPP', outcome, target, ...extra, requestId })
  }));
  return { status: response.status, requestId, body: await response.json() as { leadId?: string; nextAt?: string | null; error?: string } };
}
const takeBack = (id: string) => undo(new Request('http://localhost', { method: 'DELETE' }), { params: Promise.resolve({ id }) });
const state = (id: string) => prisma.lead.findUniqueOrThrow({ where: { id }, include: {
  activities: { orderBy: { createdAt: 'asc' } }, stageHistory: { orderBy: { createdAt: 'asc' } },
  crmTasks: { orderBy: { createdAt: 'asc' } }, followUps: { orderBy: { createdAt: 'asc' } }, cadenceEnrollment: true
} });
const task = (leadId: string, data: Record<string, unknown> = {}) => prisma.crmTask.create({ data: {
  leadId, title: 'Retornar', type: 'PHONE', dueDate: friday, assigneeId: 'contact-member', createdById: 'contact-member', updatedById: 'contact-member', ...data
} });

describe('the next return', () => {
  test('"Sem resposta" schedules two business days ahead at 9h, skipping the weekend', async () => {
    const company = await lead();
    const result = await answer({ leadId: company.id }, 'NO_REPLY', { note: 'Deixei mensagem.' });

    expect(result).toMatchObject({ status: 201, body: { leadId: company.id, nextAt: '2026-08-18T12:00:00.000Z' } });
    const after = await state(company.id);
    expect(after.stage).toBe('CONTACTED');
    expect(after.lastMeaningfulInteractionAt).toEqual(friday);
    expect(after.activities.filter((item) => item.type === 'CONTACT')).toMatchObject([{ channel: 'WHATSAPP', note: 'Sem resposta. Deixei mensagem.' }]);
    expect(after.crmTasks).toMatchObject([{ state: 'PENDING', type: 'WHATSAPP', assigneeId: 'contact-member', dueDate: new Date('2026-08-18T12:00:00.000Z') }]);
  });

  test('"Ligar depois" uses the chosen São Paulo date and time, or tomorrow at 9h', async () => {
    const tomorrow = await answer({ leadId: (await lead()).id }, 'CALL_LATER', { channel: 'PHONE' });
    expect(tomorrow.body.nextAt).toBe('2026-08-15T12:00:00.000Z');
    expect((await answer({ leadId: (await lead()).id }, 'CALL_LATER', { date: '2026-08-20' })).body.nextAt).toBe('2026-08-20T12:00:00.000Z');
    expect((await answer({ leadId: (await lead()).id }, 'CALL_LATER', { date: '2026-08-20', time: '16:30' })).body.nextAt).toBe('2026-08-20T19:30:00.000Z');
  });

  test('refuses a date already past and writes nothing', async () => {
    const company = await lead();
    expect((await answer({ leadId: company.id }, 'CALL_LATER', { date: '2026-08-13' })).status).toBe(400);
    expect((await state(company.id)).activities).toEqual([]);
  });

  test('a pending task is moved, not duplicated', async () => {
    const company = await lead();
    const pending = await task(company.id);
    await answer({ leadId: company.id }, 'NO_REPLY');

    expect((await state(company.id)).crmTasks).toMatchObject([{ id: pending.id, title: 'Retornar', state: 'PENDING', dueDate: new Date('2026-08-18T12:00:00.000Z') }]);
  });

  test('a pending follow-up is moved, not duplicated', async () => {
    const company = await lead({ stage: 'FOLLOW_UP' });
    const pending = await prisma.followUp.create({ data: { leadId: company.id, dueDate: friday, ownerId: 'contact-member', note: 'Retorno.', returnStage: 'QUALIFIED' } });
    await answer({ leadId: company.id }, 'CALL_LATER', { date: '2026-08-21' });

    const after = await state(company.id);
    expect(after.stage).toBe('FOLLOW_UP');
    expect(after.followUps).toMatchObject([{ id: pending.id, state: 'PENDING', dueDate: new Date('2026-08-21T12:00:00.000Z') }]);
    expect(after.crmTasks).toEqual([]);
  });
});

describe('"Respondeu"', () => {
  test('moves an approached company to Em conversa without scheduling anything', async () => {
    const company = await lead();
    const result = await answer({ leadId: company.id }, 'REPLIED');

    expect(result.body.nextAt).toBeNull();
    const after = await state(company.id);
    expect(after.stage).toBe('IN_CONVERSATION');
    expect(after.stageHistory).toMatchObject([{ fromStage: 'CONTACTED', toStage: 'IN_CONVERSATION' }]);
    expect(after.crmTasks).toEqual([]);
  });

  test('closes the pending follow-up and goes back to the stage it came from', async () => {
    const company = await lead({ stage: 'FOLLOW_UP' });
    await prisma.followUp.create({ data: { leadId: company.id, dueDate: friday, ownerId: 'contact-member', note: 'Retorno.', returnStage: 'PROPOSAL' } });
    await answer({ leadId: company.id }, 'REPLIED');

    const after = await state(company.id);
    expect(after.stage).toBe('PROPOSAL');
    expect(after.followUps).toMatchObject([{ state: 'COMPLETED' }]);
  });

  test('completes the return that was due and pauses the cadence', async () => {
    const company = await lead();
    const pending = await task(company.id);
    await prisma.cadenceEnrollment.create({ data: { leadId: company.id, ownerId: 'contact-member', policyVersion: 'test', status: 'ACTIVE', nextDueAt: friday, lastActivityAt: friday } });
    await answer({ leadId: company.id }, 'REPLIED');

    const after = await state(company.id);
    expect(after.crmTasks).toMatchObject([{ id: pending.id, state: 'COMPLETED' }]);
    expect(after.cadenceEnrollment).toMatchObject({ status: 'PAUSED', pauseReason: expect.stringContaining('Respondeu') });
  });
});

describe('cadence', () => {
  test('a contact on its due step advances it and keeps the single pending task', async () => {
    const company = await lead();
    const step = await task(company.id);
    const enrollment = await prisma.cadenceEnrollment.create({ data: { leadId: company.id, ownerId: 'contact-member', policyVersion: 'test', status: 'WAITING_HUMAN', attempt: 1, activeTaskId: step.id, nextDueAt: friday, lastActivityAt: friday } });
    await prisma.crmTask.update({ where: { id: step.id }, data: { effectKey: `cadence:${enrollment.id}:1` } });
    await answer({ leadId: company.id }, 'NO_REPLY');

    const after = await state(company.id);
    expect(after.crmTasks).toMatchObject([{ id: step.id, state: 'PENDING', dueDate: new Date('2026-08-18T12:00:00.000Z') }]);
    expect(after.cadenceEnrollment).toMatchObject({ status: 'ACTIVE', attempt: 1, activeTaskId: null, pauseReason: null });
  });
});

describe('approaches', () => {
  test('the first answer is one approach and later contacts add none', async () => {
    const business = { osmId: `contact-${randomUUID()}`, name: 'Oficina Nova', phone: '(11) 98888-1234' };
    const first = await answer({ business }, 'REPLIED');
    expect(first.status).toBe(201);
    await answer({ leadId: first.body.leadId }, 'NO_REPLY');

    const after = await state(first.body.leadId!);
    expect(after.stage).toBe('IN_CONVERSATION');
    expect(getApproachEvents(after.activities, after.stageHistory)).toHaveLength(1);
  });

  test('a company approached before gets no new approach', async () => {
    const company = await lead();
    await prisma.stageHistory.create({ data: { leadId: company.id, actorId: 'contact-member', fromStage: 'NEW', toStage: 'CONTACTED', createdAt: new Date('2026-08-01T12:00:00Z') } });
    await answer({ leadId: company.id }, 'REPLIED');

    const after = await state(company.id);
    expect(getApproachEvents(after.activities, after.stageHistory)).toEqual([expect.objectContaining({ createdAt: new Date('2026-08-01T12:00:00Z') })]);
  });
});

describe('the same answer sent twice', () => {
  test('registers once, even when both requests arrive together', async () => {
    const company = await lead();
    const requestId = randomUUID();
    const both = await Promise.all([answer({ leadId: company.id }, 'NO_REPLY', { requestId }), answer({ leadId: company.id }, 'NO_REPLY', { requestId })]);

    expect(both.map((item) => item.status).sort()).toEqual([200, 201]);
    const after = await state(company.id);
    expect(after.activities.filter((item) => item.type === 'CONTACT')).toHaveLength(1);
    expect(after.crmTasks).toHaveLength(1);
  });
});

describe('Desfazer', () => {
  const snapshot = async (id: string) => {
    const { version: _version, crmTasks, followUps, cadenceEnrollment, ...rest } = await state(id);
    const strip = <T extends { updatedAt: Date }>({ updatedAt: _updatedAt, ...row }: T) => row;
    return { ...rest, crmTasks: crmTasks.map(strip), followUps: followUps.map(strip), cadenceEnrollment: cadenceEnrollment && strip(cadenceEnrollment) };
  };

  test('puts stage, last interaction, tasks, follow-up and cadence back exactly', async () => {
    const company = await lead({ stage: 'FOLLOW_UP', lastMeaningfulInteractionAt: new Date('2026-08-10T12:00:00Z'), postFollowUpAt: new Date('2026-08-09T12:00:00Z') });
    await prisma.followUp.create({ data: { leadId: company.id, dueDate: friday, ownerId: 'contact-member', note: 'Retorno.', returnStage: 'QUALIFIED' } });
    const step = await task(company.id);
    await prisma.cadenceEnrollment.create({ data: { leadId: company.id, ownerId: 'contact-member', policyVersion: 'test', status: 'WAITING_HUMAN', attempt: 1, activeTaskId: step.id, nextDueAt: friday, lastActivityAt: friday } });
    const before = await snapshot(company.id);

    for (const outcome of ['REPLIED', 'NO_REPLY']) {
      const { requestId } = await answer({ leadId: company.id }, outcome);
      expect(await snapshot(company.id)).not.toEqual(before);
      expect((await takeBack(requestId)).status).toBe(200);
      expect(await snapshot(company.id)).toEqual(before);
    }
  });

  test('removes the task it created', async () => {
    const company = await lead();
    const before = await snapshot(company.id);
    const { requestId } = await answer({ leadId: company.id }, 'NO_REPLY');
    await takeBack(requestId);

    expect(await snapshot(company.id)).toEqual(before);
  });

  test('a second tap on Desfazer changes nothing more', async () => {
    const company = await lead();
    const { requestId } = await answer({ leadId: company.id }, 'NO_REPLY');
    const statuses = await Promise.all([takeBack(requestId), takeBack(requestId)]);

    expect(statuses.map((response) => response.status)).toEqual([200, 200]);
    expect((await state(company.id)).activities).toEqual([]);
  });

  test.each([
    ['the stage changed', (id: string) => prisma.lead.update({ where: { id }, data: { version: { increment: 1 }, stage: 'QUALIFIED' } })],
    ['a note was added', (id: string) => prisma.activity.create({ data: { leadId: id, actorId: 'other', type: 'CONTACT', note: 'Falei de novo.', createdAt: new Date(friday.getTime() + 1000) } })],
    ['the task was rescheduled', (id: string) => prisma.crmTask.updateMany({ where: { leadId: id }, data: { dueDate: new Date('2026-08-30T12:00:00Z'), updatedAt: new Date(friday.getTime() + 1000) } })]
  ])('is refused with a warning when %s afterwards', async (_name, change) => {
    const company = await lead();
    const { requestId } = await answer({ leadId: company.id }, 'NO_REPLY');
    await change(company.id);
    const changed = await snapshot(company.id);
    const response = await takeBack(requestId);

    expect(response.status).toBe(409);
    await expect(response.json()).resolves.toMatchObject({ error: expect.stringContaining('mudou') });
    expect(await snapshot(company.id)).toEqual(changed);
  });

  test('only the person who answered can undo', async () => {
    const { requestId } = await answer({ leadId: (await lead()).id }, 'NO_REPLY');
    session.id = 'someone-else';
    expect((await takeBack(requestId)).status).toBe(404);
  });

  test('takes a company that was not in the funnel out of it again', async () => {
    const candidate = await prisma.prospectCandidate.create({ data: { externalId: `contact-${randomUUID()}`, name: 'Clínica Luz', normalizedName: 'clinica luz', identityFingerprint: randomUUID(), phone: '11988881234', category: 'clinic', source: 'test' } });
    const result = await answer({ candidateId: candidate.id }, 'NO_REPLY');
    expect(result.status).toBe(201);
    expect(await prisma.prospectCandidate.findUniqueOrThrow({ where: { id: candidate.id } })).toMatchObject({ leadId: result.body.leadId, status: 'PROMOTED' });

    expect((await takeBack(result.requestId)).status).toBe(200);
    expect(await prisma.lead.findUnique({ where: { id: result.body.leadId } })).toBeNull();
    const restored = await prisma.prospectCandidate.findUniqueOrThrow({ where: { id: candidate.id }, include: { feedback: true } });
    expect(restored).toMatchObject({ leadId: null, status: candidate.status, feedback: null });
  });
});

describe('the wrong company', () => {
  test('never writes to a company of another account', async () => {
    await unscopedPrisma.organization.upsert({ where: { id: 'contact-other-org' }, create: { id: 'contact-other-org', name: 'Outra', inviteToken: 'contact-other-org' }, update: {} });
    const other = await unscopedPrisma.lead.create({ data: { organizationId: 'contact-other-org', osmId: `contact-${randomUUID()}`, name: 'De outra conta' } });
    try {
      expect((await answer({ leadId: other.id }, 'NO_REPLY')).status).toBe(404);
      expect(await unscopedPrisma.activity.count({ where: { leadId: other.id } })).toBe(0);
    } finally {
      await unscopedPrisma.lead.delete({ where: { id: other.id } });
      await unscopedPrisma.organization.delete({ where: { id: 'contact-other-org' } });
    }
  });

  test('refuses a company in the trash', async () => {
    const company = await lead({ stage: 'DISCARDED', discardedAt: friday });
    expect((await answer({ leadId: company.id }, 'REPLIED')).status).toBe(409);
  });
});

test('an answer can be undone for ten minutes and then stays', async () => {
  const company = await lead();
  const { requestId } = await answer({ leadId: company.id }, 'REPLIED');
  vi.setSystemTime(friday.valueOf() + 10 * 60_000 + 1);

  const late = await takeBack(requestId);
  expect(late.status).toBe(409);
  await expect(late.json()).resolves.toEqual({ error: 'Já passou o tempo de desfazer esse registro.' });
  expect((await state(company.id)).stage).toBe('IN_CONVERSATION');

  vi.setSystemTime(friday.valueOf() + 10 * 60_000);
  expect((await takeBack(requestId)).status).toBe(200);
  expect((await state(company.id)).stage).toBe('CONTACTED');
});

const pending = async (id: string) => {
  const after = await state(id);
  return [...after.followUps, ...after.crmTasks].filter((item) => item.state === 'PENDING').map((item) => item.dueDate.toISOString());
};

describe('the automatic cycle and a marked return', () => {
  const runCycle = async (at: string) => {
    vi.setSystemTime(new Date(at));
    await processLeadLifecycle(prisma as unknown as LifecycleDatabase, new Date(at));
  };

  test('leaves the company where it is while the marked return is pending, even overdue', async () => {
    const company = await lead();
    await answer({ leadId: company.id }, 'CALL_LATER', { date: '2026-08-28' });
    await runCycle('2026-08-20T12:00:00Z');
    expect((await state(company.id)).stage).toBe('CONTACTED');
    await runCycle('2026-09-05T12:00:00Z');
    expect((await state(company.id)).stage).toBe('CONTACTED');
    expect(await pending(company.id)).toEqual(['2026-08-28T12:00:00.000Z']);
  });

  test.each(['WHATSAPP', 'PHONE'])('does the same for a pending %s task', async (type) => {
    const company = await lead({ stageEnteredAt: new Date('2026-08-01T12:00:00Z') });
    await task(company.id, { type, dueDate: new Date('2026-09-30T12:00:00Z') });
    await runCycle('2026-08-14T18:00:00Z');
    expect((await state(company.id)).stage).toBe('CONTACTED');
  });

  test('still follows up a company with nothing marked', async () => {
    const company = await lead({ stageEnteredAt: new Date('2026-08-01T12:00:00Z') });
    await task(company.id, { type: 'OTHER' });
    await runCycle('2026-08-14T18:00:00Z');
    expect((await state(company.id)).stage).toBe('FOLLOW_UP');
  });
});

describe('"Respondeu" with a date while in Follow-up', () => {
  const inFollowUp = async (returnStage: 'CONTACTED' | 'PROPOSAL') => {
    const company = await lead({ stage: 'FOLLOW_UP' });
    await prisma.followUp.create({ data: { leadId: company.id, dueDate: friday, ownerId: 'contact-member', note: 'Retorno.', returnStage } });
    return company;
  };

  test.each([['CONTACTED', 'IN_CONVERSATION'], ['PROPOSAL', 'PROPOSAL']] as const)('coming from %s goes to %s with one return on the chosen date', async (from, to) => {
    const company = await inFollowUp(from);
    await answer({ leadId: company.id }, 'REPLIED', { date: '2026-08-21' });

    const after = await state(company.id);
    expect(after.stage).toBe(to);
    expect(await pending(company.id)).toEqual(['2026-08-21T12:00:00.000Z']);
    // Finishing that return is finishing a task, which never moves the company back.
    expect(after.followUps).toMatchObject([{ state: 'COMPLETED' }]);
  });

  test('an automatic return already waiting is the one that moves', async () => {
    const company = await inFollowUp('CONTACTED');
    const waiting = await task(company.id, { effectKey: `contact-return:${randomUUID()}` });
    await answer({ leadId: company.id }, 'REPLIED', { date: '2026-08-21' });

    expect((await state(company.id)).crmTasks).toMatchObject([{ id: waiting.id, state: 'PENDING' }]);
    expect(await pending(company.id)).toEqual(['2026-08-21T12:00:00.000Z']);
  });

  test('never leaves two returns pending, and Desfazer puts everything back', async () => {
    const company = await inFollowUp('CONTACTED');
    await task(company.id, { effectKey: `contact-return:${randomUUID()}` });
    const before = await state(company.id);
    for (const [outcome, date] of [['NO_REPLY', undefined], ['CALL_LATER', '2026-08-25'], ['REPLIED', '2026-08-21']] as const) {
      const { requestId } = await answer({ leadId: company.id }, outcome, { date });
      expect(await pending(company.id)).toHaveLength(1);
      await takeBack(requestId);
      const after = await state(company.id);
      const bare = (rows: Array<{ updatedAt: Date }>) => rows.map(({ updatedAt: _at, ...row }) => row);
      expect({ ...after, version: 0, followUps: bare(after.followUps), crmTasks: bare(after.crmTasks) })
        .toEqual({ ...before, version: 0, followUps: bare(before.followUps), crmTasks: bare(before.crmTasks) });
    }
  });
});

describe('a task someone set by hand for later', () => {
  test('keeps its date, and the return is created beside it', async () => {
    const company = await lead();
    const later = await task(company.id, { dueDate: new Date('2026-10-01T12:00:00Z'), title: 'Visitar a loja' });
    await answer({ leadId: company.id }, 'NO_REPLY');

    expect((await state(company.id)).crmTasks).toMatchObject([
      { id: later.id, state: 'PENDING', dueDate: new Date('2026-10-01T12:00:00Z') },
      { state: 'PENDING', dueDate: new Date('2026-08-18T12:00:00Z') }
    ]);
  });

  test('due by the end of today is the return that moves', async () => {
    const company = await lead();
    const today = await task(company.id, { dueDate: new Date('2026-08-15T02:00:00Z') });
    await answer({ leadId: company.id }, 'NO_REPLY');

    expect((await state(company.id)).crmTasks).toMatchObject([{ id: today.id, dueDate: new Date('2026-08-18T12:00:00Z') }]);
  });
});

describe('"Marcar como abordada"', () => {
  test('counts as the last interaction', async () => {
    const osmId = `contact-${randomUUID()}`;
    const response = await markApproached(new Request('http://localhost/api/leads', {
      method: 'POST', body: JSON.stringify({ business: { osmId, name: 'Mercado' }, channel: 'WHATSAPP' })
    }));
    expect(response.status).toBe(201);
    expect((await prisma.lead.findFirstOrThrow({ where: { osmId } })).lastMeaningfulInteractionAt).toEqual(friday);
  });
});
