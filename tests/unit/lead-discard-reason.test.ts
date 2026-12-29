import { beforeEach, describe, expect, test, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ getCurrentUser: vi.fn() }));

vi.mock('../../lib/auth', () => ({ getCurrentUser: mocks.getCurrentUser }));

import { PATCH } from '../../app/api/leads/[id]/route';
import { POST as UNDO } from '../../app/api/leads/[id]/undo-move/route';
import { getCrmBoardLeads } from '../../lib/crm-board';
import { prisma } from '../../lib/db';

const params = (id: string) => ({ params: Promise.resolve({ id }) });

async function move(id: string, stage: string, extra: Record<string, unknown> = {}) {
  const current = await prisma.lead.findUniqueOrThrow({ where: { id } });
  return PATCH(new Request(`http://localhost/api/leads/${id}`, {
    method: 'PATCH',
    body: JSON.stringify({ stage, expectedStage: current.stage, expectedStageEnteredAt: current.stageEnteredAt.toISOString(), ...extra })
  }), params(id));
}

const newLead = () => prisma.lead.create({ data: { osmId: `node/discard-${Math.random()}`, stage: 'IN_CONVERSATION' } });
const reasons = (leadId: string) => prisma.activity.findMany({
  where: { leadId, type: 'DISCARDED' }, orderBy: { createdAt: 'asc' }, select: { discardReason: true, discardNote: true }
});
const onBoard = async (id: string) => (await getCrmBoardLeads()).find((lead) => lead.id === id)!;

describe('why a company was discarded', () => {
  beforeEach(async () => {
    mocks.getCurrentUser.mockResolvedValue({ id: 'internal-equipe' });
    await prisma.activity.deleteMany();
    await prisma.followUp.deleteMany();
    await prisma.lead.deleteMany();
  });

  test('is kept in the history and shown on the card in the trash', async () => {
    const lead = await newLead();
    expect((await move(lead.id, 'DISCARDED', { discardReason: 'PRICE' })).status).toBe(200);

    expect(await reasons(lead.id)).toEqual([{ discardReason: 'PRICE', discardNote: null }]);
    expect((await onBoard(lead.id)).discard).toEqual({ reason: 'PRICE', note: null });
  });

  test('keeps the earlier one after the company is recovered and discarded again', async () => {
    const lead = await newLead();
    await move(lead.id, 'DISCARDED', { discardReason: 'TIMING' });
    await move(lead.id, 'CONTACTED');
    expect((await onBoard(lead.id)).discard).toBeNull();
    await move(lead.id, 'DISCARDED', { discardReason: 'OTHER', discardNote: '  Fechou as portas  ' });

    expect(await reasons(lead.id)).toEqual([
      { discardReason: 'TIMING', discardNote: null },
      { discardReason: 'OTHER', discardNote: 'Fechou as portas' }
    ]);
    expect((await onBoard(lead.id)).discard).toEqual({ reason: 'OTHER', note: 'Fechou as portas' });
  });

  test('is optional, so companies discarded before have none and nothing breaks', async () => {
    const lead = await newLead();
    expect((await move(lead.id, 'DISCARDED')).status).toBe(200);
    expect((await onBoard(lead.id)).discard).toBeNull();
  });

  test.each([
    [{ discardReason: 'CHEAP' }],
    [{ discardReason: 'PRICE', discardNote: 'x'.repeat(501) }]
  ])('refuses an unknown reason or an oversized note: %o', async (extra) => {
    const lead = await newLead();
    expect((await move(lead.id, 'DISCARDED', extra)).status).toBe(400);
    expect((await prisma.lead.findUniqueOrThrow({ where: { id: lead.id } })).stage).toBe('IN_CONVERSATION');
  });

  test('refuses a reason on any other change of stage', async () => {
    const lead = await newLead();
    expect((await move(lead.id, 'PROPOSAL', { discardReason: 'PRICE' })).status).toBe(400);
  });

  test('goes away with the rest when the discard is undone', async () => {
    const lead = await newLead();
    const { undo } = await (await move(lead.id, 'DISCARDED', { discardReason: 'NO_FIT' })).json() as { undo: string };
    const response = await UNDO(new Request(`http://localhost/api/leads/${lead.id}/undo-move`, { method: 'POST', body: JSON.stringify({ token: undo }) }), params(lead.id));

    expect(response.status).toBe(200);
    expect(await reasons(lead.id)).toEqual([]);
  });
});
