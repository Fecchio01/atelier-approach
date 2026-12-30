import { afterAll, beforeEach, describe, expect, test, vi } from 'vitest';

const tenant = vi.hoisted(() => ({ id: 'arvello' }));
vi.mock('@/lib/tenant', () => ({
  PRIMARY_ORGANIZATION_ID: 'arvello',
  runAsOrganization: async (_id: string, work: () => Promise<unknown>) => await work(),
  currentOrganizationId: async () => tenant.id,
  isPrimaryOrganization: async () => tenant.id === 'arvello'
}));

import { unscopedPrisma } from '../../lib/db';
import { getTodayQueue } from '../../lib/today-queue';

const now = new Date('2026-12-29T13:00:00Z');
const day = 86_400_000;
const ago = (days: number) => new Date(now.valueOf() - days * day);
const ahead = (days: number) => new Date(now.valueOf() + days * day);

let count = 0;
const company = (name: string, data: Record<string, unknown> = {}) => unscopedPrisma.lead.create({
  data: { osmId: `today/${count++}`, name, stageEnteredAt: ago(10), ...data }
});
const followUp = (leadId: string, dueDate: Date, data: Record<string, unknown> = {}) =>
  unscopedPrisma.followUp.create({ data: { leadId, dueDate, ownerId: 'today-ana', note: 'Retomar', ...data } });
const task = (leadId: string, dueDate: Date, data: Record<string, unknown> = {}) =>
  unscopedPrisma.crmTask.create({ data: { leadId, dueDate, title: 'Ligar', type: 'PHONE', assigneeId: 'today-ana', createdById: 'today-ana', updatedById: 'today-ana', ...data } });

const clean = async () => {
  await unscopedPrisma.lead.deleteMany();
  await unscopedPrisma.memberProfile.deleteMany({ where: { id: { startsWith: 'today-' } } });
};
beforeEach(async () => {
  tenant.id = 'arvello';
  await clean();
  await unscopedPrisma.memberProfile.create({ data: { id: 'today-ana', name: 'Ana', email: 'ana@today.test' } });
  await unscopedPrisma.memberProfile.create({ data: { id: 'today-saiu', name: 'Saiu', email: 'saiu@today.test', removedAt: ago(1) } });
});
afterAll(clean);

const listed = async () => Object.fromEntries((await getTodayQueue(now)).items.map((item) => [item.leadName, item.reasons.map((reason) => reason.kind)]));

describe('gathering the queue', () => {
  test('brings what is due and what stopped, and leaves out what has a next step', async () => {
    await followUp((await company('Retorno vencido')).id, ago(2));
    await followUp((await company('Retorno futuro')).id, ahead(3));
    await task((await company('Tarefa de hoje')).id, now);
    await company('Reuniao de hoje', { stage: 'MEETING', meetingAt: new Date('2026-12-29T19:00:00Z') });
    await company('Reuniao de depois', { stage: 'MEETING', meetingAt: ahead(3) });

    await company('Conversa de 3 dias', { stage: 'IN_CONVERSATION', stageEnteredAt: ago(3) });
    await company('Conversa de 2 dias', { stage: 'IN_CONVERSATION', stageEnteredAt: ago(2) });
    await company('Conversa respondida ontem', { stage: 'IN_CONVERSATION', lastMeaningfulInteractionAt: ago(1) });
    await company('Proposta parada', { stage: 'PROPOSAL' });
    const scheduled = await company('Proposta com tarefa futura', { stage: 'PROPOSAL' });
    await task(scheduled.id, ahead(2));
    const cadence = await company('Em cadencia', { stage: 'QUALIFIED' });
    await unscopedPrisma.cadenceEnrollment.create({ data: { leadId: cadence.id, ownerId: 'today-ana', policyVersion: '1', nextDueAt: ahead(2), lastActivityAt: ago(1) } });
    await company('Depois do retorno', { stage: 'CONTACTED', postFollowUpAt: ago(4) });
    await company('Recem abordada', { stage: 'CONTACTED', stageEnteredAt: ago(1) });

    await company('Cliente quieto', { stage: 'WON', wonAt: ago(30), stageEnteredAt: ago(30) });
    await company('Cliente de 29 dias', { stage: 'WON', wonAt: ago(29), stageEnteredAt: ago(29) });
    await company('Cliente ouvido', { stage: 'WON', wonAt: ago(200), stageEnteredAt: ago(200), lastMeaningfulInteractionAt: ago(5) });

    await followUp((await company('Na lixeira', { stage: 'DISCARDED' })).id, ago(2));

    expect(await listed()).toEqual({
      'Retorno vencido': ['FOLLOW_UP'],
      'Tarefa de hoje': ['TASK'],
      'Reuniao de hoje': ['MEETING'],
      'Conversa de 3 dias': ['STALLED'],
      'Proposta parada': ['PROPOSAL'],
      'Depois do retorno': ['STALLED'],
      'Cliente quieto': ['CLIENT']
    });
  });

  test('keeps the other reasons of a company with something late', async () => {
    const both = await company('Proposta e tarefa', { stage: 'PROPOSAL' });
    await task(both.id, ago(1));
    expect(await listed()).toEqual({ 'Proposta e tarefa': ['TASK', 'PROPOSAL'] });
  });

  test('does not call a return that is waiting a "follow-up without date"', async () => {
    await followUp((await company('Retorno vencido', { stage: 'FOLLOW_UP' })).id, ago(1));
    await company('Sem data', { stage: 'FOLLOW_UP' });
    expect(await listed()).toEqual({ 'Retorno vencido': ['FOLLOW_UP'], 'Sem data': ['STALLED'] });
  });

  test('gives work of someone who left to the team', async () => {
    await task((await company('De quem saiu')).id, ago(1), { assigneeId: 'today-saiu' });
    const { items, names } = await getTodayQueue(now);
    expect(items[0].reasons[0].ownerId).toBeNull();
    expect(names['today-ana']).toBe('Ana');
  });

  test('never shows one company what belongs to another', async () => {
    for (const organizationId of ['arvello', 'today-other']) {
      const name = (what: string) => `${what} de ${organizationId}`;
      await followUp((await company(name('Retorno'), { organizationId })).id, ago(1));
      await task((await company(name('Tarefa'), { organizationId })).id, ago(1));
      await company(name('Reuniao'), { organizationId, stage: 'MEETING', meetingAt: ago(1) });
      await company(name('Parada'), { organizationId, stage: 'PROPOSAL' });
      await company(name('Cliente'), { organizationId, stage: 'WON', wonAt: ago(90), stageEnteredAt: ago(90) });
    }
    await unscopedPrisma.memberProfile.create({ data: { id: 'today-outra', organizationId: 'today-other', name: 'Outra', email: 'outra@today.test' } });

    for (const [organizationId, other] of [['arvello', 'today-other'], ['today-other', 'arvello']]) {
      tenant.id = organizationId;
      const { items, names } = await getTodayQueue(now);
      expect(items).toHaveLength(5);
      expect(items.every((item) => item.leadName.endsWith(organizationId))).toBe(true);
      expect(JSON.stringify({ items, names })).not.toContain(other);
      expect(Object.keys(names)).toContain(organizationId === 'arvello' ? 'today-ana' : 'today-outra');
      expect(Object.keys(names)).not.toContain(organizationId === 'arvello' ? 'today-outra' : 'today-ana');
    }
  });

  test('answers quickly with 200 companies', async () => {
    await unscopedPrisma.lead.createMany({ data: Array.from({ length: 200 }, (_, index) => ({
      id: `today-many-${index}`, osmId: `today/many-${index}`, name: `Empresa ${index}`, stageEnteredAt: ago(40),
      stage: (['CONTACTED', 'IN_CONVERSATION', 'PROPOSAL', 'WON', 'MEETING'] as const)[index % 5],
      wonAt: index % 5 === 3 ? ago(40) : null, meetingAt: index % 5 === 4 ? ago(1) : null
    })) });
    await unscopedPrisma.followUp.createMany({ data: Array.from({ length: 40 }, (_, index) => ({ leadId: `today-many-${index * 5}`, dueDate: ago(index % 3), ownerId: 'today-ana', note: 'Retomar' })) });

    const started = performance.now();
    const { items } = await getTodayQueue(now);
    expect(performance.now() - started).toBeLessThan(1500);
    expect(items).toHaveLength(200);
  });
});
