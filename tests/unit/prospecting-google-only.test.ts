import { beforeEach, describe, expect, test, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ campaign: { current: {} as Record<string, unknown> }, overture: vi.fn(), start: vi.fn(), update: vi.fn() }));
vi.mock('../../lib/paid-search', () => ({ takePaidSearch: async () => true }));
vi.mock('workflow', () => ({ sleep: async () => {} }));
vi.mock('../../lib/organization-of', () => ({ organizationOfCampaign: async () => 'other' }));
vi.mock('../../lib/tenant', () => ({ runAsOrganization: (_id: string, work: () => unknown) => work() }));
vi.mock('../../lib/db', () => ({ prisma: { researchCampaign: {
  findUnique: async () => ({ ...mocks.campaign.current }),
  updateMany: mocks.update
} } }));
vi.mock('../../lib/overture-query', () => ({ searchOvertureArea: mocks.overture }));
vi.mock('../../lib/research/candidates', () => ({ countVisibleCampaignCandidates: async () => 0, filterAvailableCampaignBusinesses: async () => [], persistCampaignCandidates: async () => {} }));
vi.mock('../../lib/research/niche-expansion', () => ({ expandNicheTerms: async () => [] }));
vi.mock('../../lib/research/apify-google-places', () => ({ isApifyGooglePlacesEnabled: () => true, startApifyGooglePlacesSearch: mocks.start, getApifyGooglePlacesSearch: vi.fn() }));

import { prospectingCampaign } from '../../workflows/prospecting';

describe('research with Google Maps configured', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.campaign.current = { id: 'c1', status: 'RUNNING', checkpointVersion: 1, niche: 'Restaurante', region: 'Bahia, BA', city: 'Salvador', maxCandidates: 10, criteria: {}, checkpoint: { areas: [{ west: 0, south: 0, east: 1, north: 1, depth: 0 }], apifyAttempted: true, apifyCompleted: true } };
    mocks.update.mockImplementation(async ({ data }) => { Object.assign(mocks.campaign.current, data); return { count: 1 }; });
  });

  test('finishes after the lookup and never reads the open base', async () => {
    await expect(prospectingCampaign('c1')).resolves.toEqual({ completed: true, status: 'COMPLETED' });
    expect(mocks.overture).not.toHaveBeenCalled();
    expect(mocks.start).not.toHaveBeenCalled();
  });
});
