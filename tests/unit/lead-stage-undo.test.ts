import { beforeEach, describe, expect, test, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ getCurrentUser: vi.fn() }));

vi.mock('../../lib/auth', () => ({ getCurrentUser: mocks.getCurrentUser }));

import { PATCH } from '../../app/api/leads/[id]/route';
import { POST as UNDO } from '../../app/api/leads/[id]/undo-move/route';
import { prisma } from '../../lib/db';

const params = (id: string) => ({ params: Promise.resolve({ id }) });

async function move(id: string, stage: string, extra: Record<string, unknown> = {}) {
  const current = await prisma.lead.findUniqueOrThrow({ where: { id } });
  const response = await PATCH(new Request(`http://localhost/api/leads/${id}`, {
    method: 'PATCH',
    body: JSON.stringify({ stage, expectedStage: current.stage, expectedStageEnteredAt: current.stageEnteredAt.toISOString(), ...extra })
  }), params(id));
  expect(response.status).toBe(200);
  return await response.json() as { undo?: string };
}

const undo = (id: string, token: unknown) => UNDO(new Request(`http://localhost/api/leads/${id}/undo-move`, {
  method: 'POST', body: JSON.stringify({ token })
}), params(id));

async function snapshot(id: string) {
  const [lead, activities, history, followUps] = await Promise.all([
    prisma.lead.findUniqueOrThrow({ where: { id } }),
    prisma.activity.findMany({ where: { leadId: id }, orderBy: { id: 'asc' } }),
    prisma.stageHistory.findMany({ where: { leadId: id }, orderBy: { id: 'asc' } }),
    prisma.followUp.findMany({ where: { leadId: id }, orderBy: { id: 'asc' }, select: { id: true, state: true, dueDate: true, cancelledAt: true, cancelledById: true, returnStage: true } })
  ]);
  const { version, ...fields } = lead;
  return { fields, activities, history, followUps };
}

const entered = new Date('2026-09-01T12:00:00.000Z');
const newLead = (data: Record<string, unknown> = {}) => prisma.lead.create({ data: { osmId: `node/undo-${Math.random()}`, stageEnteredAt: entered, ...data } });

describe('undoing a move of the funnel', () => {
  beforeEach(async () => {
    mocks.getCurrentUser.mockResolvedValue({ id: 'internal-equipe' });
    await prisma.activity.deleteMany();
    await prisma.followUp.deleteMany();
    await prisma.lead.deleteMany();
  });

  test.each(['CONTACTED', 'PROPOSAL', 'FOLLOW_UP', 'NO_RESPONSE', 'DISCARDED'])('leaves no trace after moving to %s', async (stage) => {
    const lead = await newLead({ stage: 'IN_CONVERSATION' });
    const before = await snapshot(lead.id);
    const { undo: token } = await move(lead.id, stage);

    expect((await undo(lead.id, token)).status).toBe(200);
    expect(await snapshot(lead.id)).toEqual(before);
  });

  test('brings back the scheduled return that leaving Follow-up cancelled', async () => {
    const lead = await newLead({ stage: 'FOLLOW_UP' });
    await prisma.followUp.create({ data: { leadId: lead.id, ownerId: 'internal-equipe', dueDate: new Date('2027-01-10T12:00:00Z'), note: 'Retomar', returnStage: 'CONTACTED' } });
    const before = await snapshot(lead.id);
    const { undo: token } = await move(lead.id, 'PROPOSAL');

    expect((await undo(lead.id, token)).status).toBe(200);
    expect(await snapshot(lead.id)).toEqual(before);
  });

  test('restores the meeting date when the company had left Reunião', async () => {
    const lead = await newLead({ stage: 'MEETING', meetingAt: new Date('2027-01-12T15:00:00Z') });
    const { undo: token } = await move(lead.id, 'PROPOSAL');

    expect((await undo(lead.id, token)).status).toBe(200);
    expect(await prisma.lead.findUniqueOrThrow({ where: { id: lead.id } })).toMatchObject({ stage: 'MEETING', meetingAt: new Date('2027-01-12T15:00:00Z') });
  });

  test('refuses when someone changed the company afterwards', async () => {
    const lead = await newLead({ stage: 'CONTACTED' });
    const { undo: token } = await move(lead.id, 'QUALIFIED');
    await move(lead.id, 'PROPOSAL');

    const response = await undo(lead.id, token);
    expect(response.status).toBe(409);
    expect((await prisma.lead.findUniqueOrThrow({ where: { id: lead.id } })).stage).toBe('PROPOSAL');
    expect(await prisma.stageHistory.count({ where: { leadId: lead.id } })).toBe(2);
  });

  test('refuses when the return created by the move was changed', async () => {
    const lead = await newLead({ stage: 'CONTACTED' });
    const { undo: token } = await move(lead.id, 'FOLLOW_UP');
    await prisma.followUp.updateMany({ where: { leadId: lead.id }, data: { state: 'CANCELLED' } });

    expect((await undo(lead.id, token)).status).toBe(409);
    expect((await prisma.lead.findUniqueOrThrow({ where: { id: lead.id } })).stage).toBe('FOLLOW_UP');
    expect(await prisma.stageHistory.count({ where: { leadId: lead.id } })).toBe(1);
  });

  test('accepts only the person who moved, an intact token and a signed-in session', async () => {
    const lead = await newLead({ stage: 'CONTACTED' });
    const { undo: token } = await move(lead.id, 'QUALIFIED');

    expect((await undo(lead.id, `${token}x`)).status).toBe(400);
    expect((await undo('another', token)).status).toBe(400);
    mocks.getCurrentUser.mockResolvedValue({ id: 'someone-else' });
    expect((await undo(lead.id, token)).status).toBe(400);
    mocks.getCurrentUser.mockResolvedValue(null);
    expect((await undo(lead.id, token)).status).toBe(401);
    expect((await prisma.lead.findUniqueOrThrow({ where: { id: lead.id } })).stage).toBe('QUALIFIED');
  });

  test('is not offered for a sale, for reopening one, or when more than the stage changed', async () => {
    const lead = await newLead({ stage: 'PROPOSAL' });
    expect((await move(lead.id, 'WON', { saleValue: 100 })).undo).toBeUndefined();
    expect((await move(lead.id, 'PROPOSAL')).undo).toBeUndefined();
    expect((await move(lead.id, 'QUALIFIED', { activity: { channel: 'PHONE', note: 'Ligamos.' } })).undo).toBeUndefined();
  });
});
