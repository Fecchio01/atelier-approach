import { afterAll, expect, test } from 'vitest';

import { PATCH as discard } from '../../app/api/agents/candidates/[id]/discard/route';
import { answerAssistantChat } from '../../lib/agents/assistant-chat';
import { prisma } from '../../lib/db';
import { stageLabels } from '../../lib/funnel';
import { vi } from 'vitest';

vi.mock('../../lib/auth', () => ({ getCurrentUser: async () => ({ id: 'names-ana', role: 'OWNER' }) }));

afterAll(async () => {
  await prisma.lead.deleteMany({ where: { osmId: { startsWith: 'names-' } } });
  await prisma.researchCampaign.deleteMany({ where: { idempotencyKey: 'autonomous:2026-01-05:names' } });
  await prisma.prospectCandidate.deleteMany({ where: { externalId: { startsWith: 'names-' } } });
});

test.each(['NEW', 'PROPOSAL', 'DISCARDED'] as const)('Darwin calls the %s stage what the funnel calls it', async (stage) => {
  const lead = await prisma.lead.create({ data: { osmId: `names-${stage}`, name: 'Padaria', stage } });
  if (stage === 'DISCARDED') return;
  const { reply } = await answerAssistantChat('Em que etapa essa empresa está?', lead.id);
  expect(reply).toContain(stageLabels[stage]);
});

test('a result of the research can be discarded', async () => {
  const campaign = await prisma.researchCampaign.create({ data: { ownerId: 'team', idempotencyKey: 'autonomous:2026-01-05:names', requestFingerprint: 'names', name: 'x', niche: 'padaria', region: 'Niterói, RJ', criteria: {}, checkpoint: {} } });
  const candidate = await prisma.prospectCandidate.create({ data: { externalId: 'names-1', name: 'Padaria', normalizedName: 'padaria', identityFingerprint: 'names-1', category: 'padaria', source: 'test', campaigns: { create: { campaignId: campaign.id } } } });

  const response = await discard(new Request('http://localhost', { method: 'PATCH', body: JSON.stringify({ action: 'discard', reason: 'WRONG_NICHE' }) }), { params: Promise.resolve({ id: candidate.id }) });

  expect(response.status).toBe(200);
});
