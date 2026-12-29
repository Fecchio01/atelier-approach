import { randomUUID } from 'node:crypto';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

// Authentication is the only boundary replaced; everything else runs on the isolated PostgreSQL DB.
vi.mock('../../lib/auth', () => ({ getCurrentUser: async () => ({ id: 'cadence-member' }) }));
import { POST as cadenceAction } from '../../app/api/leads/[id]/cadence/route';
import { PATCH as patchTask } from '../../app/api/crm/tasks/[id]/route';
import { POST as bulkTasks } from '../../app/api/crm/tasks/bulk/route';
import { processFollowUpCadences } from '../../lib/agents/specialists/follow-up';
import { prisma } from '../../lib/db';

const leadIds: string[] = [];
afterEach(async () => { await prisma.lead.deleteMany({ where: { id: { in: leadIds.splice(0) } } }); });

async function lead(data: Record<string, unknown> = {}) {
  const created = await prisma.lead.create({ data: { osmId: `cadence-${randomUUID()}`, name: 'Padaria', stage: 'CONTACTED', ...data } });
  leadIds.push(created.id);
  return created;
}
const act = (id: string, action: string) => cadenceAction(
  new Request('http://localhost', { method: 'POST', body: JSON.stringify({ action }) }), { params: Promise.resolve({ id }) }
);

async function dueCadence(leadId: string, extra: Record<string, unknown> = {}) {
  const anHourAgo = new Date(Date.now() - 3_600_000);
  return prisma.cadenceEnrollment.create({ data: { leadId, ownerId: 'cadence-member', policyVersion: 'test', status: 'ACTIVE', nextDueAt: anHourAgo, lastActivityAt: anHourAgo, ...extra } });
}
const pendingTask = (leadId: string, data: Record<string, unknown> = {}) => prisma.crmTask.create({ data: {
  leadId, title: 'Enviar material', type: 'OTHER', dueDate: new Date(), assigneeId: 'cadence-member', createdById: 'cadence-member', updatedById: 'cadence-member', ...data
} });
const enrollmentOf = (leadId: string) => prisma.cadenceEnrollment.findUniqueOrThrow({ where: { leadId } });
const tasksOf = (leadId: string) => prisma.crmTask.findMany({ where: { leadId }, orderBy: { createdAt: 'asc' } });

beforeEach(async () => {
  await prisma.agentAutomationSettings.upsert({ where: { id: 'team' }, create: { id: 'team', paused: false }, update: { paused: false } });
});

describe('cadence', () => {
  test('accepts a company whose first approach was just registered', async () => {
    const company = await lead();
    await prisma.activity.create({ data: { leadId: company.id, actorId: 'cadence-member', type: 'CONTACT', channel: 'WHATSAPP', note: 'Primeira abordagem.' } });

    const response = await act(company.id, 'START');

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({ enrollment: { status: 'ACTIVE', attempt: 0 } });
  });

  test('still refuses a company nobody has approached', async () => {
    expect((await act((await lead()).id, 'START')).status).toBe(409);
  });

  test('waits for a pending action instead of pausing before its first task', async () => {
    const company = await lead();
    await dueCadence(company.id);
    const manual = await pendingTask(company.id);

    await processFollowUpCadences();
    const waiting = await enrollmentOf(company.id);
    expect(waiting).toMatchObject({ status: 'ACTIVE', attempt: 0, pauseReason: null });
    expect(waiting.nextDueAt.getTime()).toBeGreaterThan(Date.now());

    await prisma.crmTask.update({ where: { id: manual.id }, data: { state: 'COMPLETED' } });
    await processFollowUpCadences(new Date(waiting.nextDueAt.getTime() + 1000));
    expect(await enrollmentOf(company.id)).toMatchObject({ status: 'WAITING_HUMAN', attempt: 1 });
  });

  test('creates the first task again when a finished cadence is restarted', async () => {
    const company = await lead({ lastMeaningfulInteractionAt: new Date(Date.now() - 30 * 86_400_000) });
    const enrollment = await dueCadence(company.id, { status: 'CANCELLED' });
    await pendingTask(company.id, { state: 'COMPLETED', effectKey: `cadence:${enrollment.id}:1` });

    await act(company.id, 'START');
    await processFollowUpCadences();

    expect(await enrollmentOf(company.id)).toMatchObject({ status: 'WAITING_HUMAN', attempt: 1 });
    expect((await tasksOf(company.id)).filter((task) => task.state === 'PENDING')).toHaveLength(1);
  });
});

describe('completing the cadence task', () => {
  async function waiting() {
    const company = await lead();
    const enrollment = await dueCadence(company.id);
    await processFollowUpCadences();
    const [task] = await tasksOf(company.id);
    return { company, enrollment, task };
  }

  test.each([
    ['one by one', (task: { id: string }) => patchTask(new Request('http://localhost', { method: 'PATCH', body: JSON.stringify({ action: 'COMPLETE' }) }), { params: Promise.resolve({ id: task.id }) })],
    ['in bulk', (task: { id: string; updatedAt: Date }) => bulkTasks(new Request('http://localhost', { method: 'POST', body: JSON.stringify({ action: 'COMPLETE', items: [{ id: task.id, updatedAt: task.updatedAt.toISOString() }] }) }))]
  ])('%s advances the cadence', async (_name, complete) => {
    const { company, task } = await waiting();
    expect((await complete(task)).status).toBe(200);
    const next = await enrollmentOf(company.id);
    expect(next).toMatchObject({ status: 'ACTIVE', attempt: 1, activeTaskId: null });
    expect(next.nextDueAt.getTime()).toBeGreaterThan(Date.now());
  });
});
