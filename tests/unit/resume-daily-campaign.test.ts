import { describe, expect, test, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ campaign: {} as Record<string, any> }));
vi.mock('../../lib/db', () => ({ prisma: {
  agentAutomationSettings: { findUnique: async () => null },
  researchCampaign: {
    findMany: async () => [{ ...mocks.campaign }],
    findUnique: async () => ({ ...mocks.campaign }),
    updateMany: async ({ data }: { data: Record<string, unknown> }) => { Object.assign(mocks.campaign, data); return { count: 1 }; },
    update: async () => ({})
  }
} }));
vi.mock('../../lib/fsq-places', async (original) => ({ ...await original<typeof import('../../lib/fsq-places')>(), isFsqEnabled: () => true }));
vi.mock('../../lib/research/candidates', () => ({ countVisibleCampaignCandidates: async () => 1 }));
vi.mock('../../lib/research/runtime', () => ({ startProspectingCampaign: async () => ({ runId: 'run-2' }), cancelProspectingRun: async () => {} }));

import { resumeIncompleteDailyCampaign } from '../../lib/agents/resume-incomplete-daily-campaign';

describe('resuming a short daily list', () => {
  test('tries Foursquare again without paying for Google again or repeating cities', async () => {
    Object.assign(mocks.campaign, {
      id: 'c1', status: 'COMPLETED', niche: 'barbearia', criteria: { automatic: true }, maxCandidates: 10, checkpointVersion: 3,
      checkpoint: { areas: [], apifyAttempted: true, apifyCompleted: true, fsqCities: ['sao paulo, sp'], fsqRunCities: 1, fsqCity: 'santos, sp', fsqAttempts: 3, fsqUnavailable: true }
    });
    expect(await resumeIncompleteDailyCampaign()).toMatchObject({ resumed: true });
    expect(mocks.campaign.checkpoint).toEqual({ areas: [], apifyAttempted: true, apifyCompleted: true, fsqCities: ['sao paulo, sp'], resumeRounds: 1, resumedAt: expect.any(String) });
  });
});
