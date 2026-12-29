import { beforeEach, describe, expect, test, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ getCurrentUser: vi.fn() }));

vi.mock('../../lib/auth', () => ({ getCurrentUser: mocks.getCurrentUser }));

import { PATCH } from '../../app/api/leads/[id]/route';
import { GET as queue } from '../../app/api/crm/tasks/route';
import { getCrmBoardVersion } from '../../lib/crm-board-version';
import { prisma } from '../../lib/db';

async function setMeeting(id: string, meetingAt: string) {
  return PATCH(new Request(`http://localhost/api/leads/${id}`, { method: 'PATCH', body: JSON.stringify({ meetingAt }) }), { params: Promise.resolve({ id }) });
}

describe('a new meeting date reaches the other screens', () => {
  beforeEach(async () => {
    mocks.getCurrentUser.mockResolvedValue({ id: 'internal-equipe' });
    await prisma.followUp.deleteMany();
    await prisma.crmTask.deleteMany();
    await prisma.lead.deleteMany();
  });

  test('is listed among the actions with its new time', async () => {
    const lead = await prisma.lead.create({ data: { osmId: 'node/meeting-queue', name: 'Oficina', stage: 'MEETING', meetingAt: new Date('2027-01-12T15:00:00Z') } });
    await setMeeting(lead.id, '2027-01-14T18:30:00.000Z');

    const { items } = await (await queue(new Request('http://localhost/api/crm/tasks'))).json() as { items: Record<string, unknown>[] };
    expect(items).toEqual([expect.objectContaining({ kind: 'MEETING', leadId: lead.id, leadName: 'Oficina', title: 'Reunião', dueDate: '2027-01-14T18:30:00.000Z' })]);
  });

  test('changes the version the open screens poll, though it writes no history', async () => {
    const lead = await prisma.lead.create({ data: { osmId: 'node/meeting-version', stage: 'MEETING', meetingAt: new Date('2027-01-12T15:00:00Z') } });
    const before = await getCrmBoardVersion();
    await setMeeting(lead.id, '2027-01-14T18:30:00.000Z');

    expect(await getCrmBoardVersion()).not.toBe(before);
  });
});
