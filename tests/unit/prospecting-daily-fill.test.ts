import { beforeEach, describe, expect, test, vi } from 'vitest';

import type { ExternalBusiness } from '../../lib/osm';

const mocks = vi.hoisted(() => ({
  campaign: { current: {} as Record<string, any> }, saved: [] as Array<Record<string, any>>,
  fsq: vi.fn(), apifyStart: vi.fn(), apifyGet: vi.fn(), apifyEnabled: { current: true }
}));
vi.mock('../../lib/paid-search', () => ({ takePaidSearch: async () => true }));
vi.mock('workflow', () => ({ sleep: async () => {} }));
vi.mock('../../lib/organization-of', () => ({ organizationOfCampaign: async () => 'other' }));
vi.mock('../../lib/db', () => {
  const researchCampaign = {
    findUnique: async () => ({ ...mocks.campaign.current }),
    updateMany: async ({ where, data }: any) => {
      if (where.checkpointVersion !== undefined && where.checkpointVersion !== mocks.campaign.current.checkpointVersion) return { count: 0 };
      const { checkpointVersion, ...rest } = data;
      Object.assign(mocks.campaign.current, rest);
      if (checkpointVersion?.increment) mocks.campaign.current.checkpointVersion += checkpointVersion.increment;
      return { count: 1 };
    }
  };
  const prisma: Record<string, any> = { researchCampaign, organization: { findUnique: async () => null }, prospectCandidate: { findMany: async () => [] } };
  prisma.$transaction = async (work: (tx: unknown) => unknown) => work(prisma);
  return { prisma };
});
vi.mock('../../lib/overture-query', () => ({ searchOvertureArea: vi.fn() }));
vi.mock('../../lib/site-contacts', () => ({ addSiteContacts: async (businesses: unknown[]) => businesses }));
vi.mock('../../lib/osm', () => ({ createOsmSearchService: () => ({ resolveSearchBounds: async () => ({ south: -24, north: -23, west: -47, east: -46 }) }) }));
vi.mock('../../lib/fsq-places', async (original) => ({ ...await original<typeof import('../../lib/fsq-places')>(), isFsqEnabled: () => true, searchFsqByNiche: mocks.fsq }));
vi.mock('../../lib/research/niche-expansion', () => ({ expandNicheTerms: async () => [] }));
vi.mock('../../lib/research/apify-google-places', () => ({
  isApifyGooglePlacesEnabled: () => mocks.apifyEnabled.current, startApifyGooglePlacesSearch: mocks.apifyStart, getApifyGooglePlacesSearch: mocks.apifyGet
}));
vi.mock('../../lib/research/candidates', async (original) => ({
  ...await original<typeof import('../../lib/research/candidates')>(),
  countVisibleCampaignCandidates: async () => mocks.saved.length,
  filterAvailableCampaignBusinesses: async (_db: unknown, _id: string, businesses: ExternalBusiness[]) => businesses.filter(({ osmId }) => !mocks.saved.some((item) => item.osmId === osmId)),
  persistCampaignCandidates: async (_tx: unknown, _id: string, businesses: ExternalBusiness[]) => { mocks.saved.push(...businesses); }
}));

import { prospectingCampaign } from '../../workflows/prospecting';

const place = (id: string, extra: Partial<ExternalBusiness> = {}): ExternalBusiness => ({
  osmId: `fsq/${id}`, name: `Barbearia ${id}`, phone: '(11) 98888-0000', website: null, instagram: null, whatsapp: null,
  address: 'Rua A, 1, São Paulo, SP', category: 'Barbearia', latitude: -23.5, longitude: -46.6, source: 'Foursquare', ...extra
});
const many = (prefix: string, count: number, extra?: Partial<ExternalBusiness>) => Array.from({ length: count }, (_, index) => place(`${prefix}${index}`, extra));

function setup(campaign: Record<string, unknown> = {}) {
  mocks.saved.length = 0;
  mocks.campaign.current = {
    id: 'c1', status: 'RUNNING', checkpointVersion: 1, niche: 'barbearia', region: 'São Paulo, SP', city: 'São Paulo', maxCandidates: 10,
    maxAreas: 256, completedAreas: 0, criteria: { automatic: true }, checkpoint: { areas: [] }, ...campaign
  };
}

describe('the daily research fills the configured quantity', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.spyOn(console, 'error').mockImplementation(() => {});
    mocks.apifyEnabled.current = true;
    mocks.apifyStart.mockResolvedValue({ runId: 'run-1' });
    mocks.apifyGet.mockResolvedValue({ status: 'SUCCEEDED', businesses: [] });
    setup();
  });

  test('a slow first Foursquare answer is tried again instead of losing the day', async () => {
    mocks.fsq.mockRejectedValueOnce(new Error('A consulta Foursquare excedeu o tempo limite.')).mockResolvedValue(many('a', 30));
    await prospectingCampaign('c1');
    expect(mocks.saved).toHaveLength(10);
    expect(mocks.apifyStart).not.toHaveBeenCalled();
  });

  test('a city that ran out of new companies continues in the next cities', async () => {
    mocks.fsq.mockResolvedValueOnce(many('a', 1)).mockResolvedValue(many('b', 30));
    await prospectingCampaign('c1');
    expect(mocks.saved).toHaveLength(10);
  });

  test('a city named in a chat request is never replaced', async () => {
    setup({ idempotencyKey: 'autonomous:2026-12-29:plan-1-0', criteria: { automatic: true, lockCity: true, pinnedCity: true } });
    mocks.fsq.mockResolvedValue(many('a', 1));
    await prospectingCampaign('c1');
    expect(mocks.fsq).toHaveBeenCalledTimes(1);
    expect(mocks.campaign.current.status).toBe('COMPLETED');
  });

  test('with several chosen cities the others complete the list', async () => {
    setup({ criteria: { automatic: true, lockCity: true, otherCities: [{ city: 'Campinas', state: 'SP' }] } });
    mocks.fsq.mockResolvedValueOnce(many('a', 4)).mockResolvedValue(many('b', 30));
    await prospectingCampaign('c1');
    expect(mocks.saved).toHaveLength(10);
    expect(mocks.fsq).toHaveBeenCalledTimes(2);
  });

  test('a niche found by the company name counts even with a specific category', async () => {
    setup({ niche: 'advocacia', criteria: { automatic: true, lockCity: true } });
    mocks.fsq.mockResolvedValue(many('a', 12, { category: 'Law Office' }).map((item, index) => ({ ...item, name: `Silva Advocacia ${index}` })));
    await prospectingCampaign('c1');
    expect(mocks.saved).toHaveLength(10);
  });

  test('Google Maps is asked for more than what is missing, because part of it is discarded', async () => {
    setup({ criteria: { automatic: true, lockCity: true } });
    mocks.fsq.mockResolvedValue(many('a', 4));
    mocks.apifyGet.mockResolvedValue({ status: 'SUCCEEDED', businesses: many('g', 12, { source: 'Google Maps (Apify)' }).map((item) => ({ ...item, osmId: `apify/${item.osmId}` })) });
    await prospectingCampaign('c1');
    expect(mocks.apifyStart).toHaveBeenCalledWith(expect.objectContaining({ maxPlaces: 12 }));
    // They have a phone and an address, only no site: still useful when the list is short.
    expect(mocks.saved).toHaveLength(10);
  });

  test('an unavailable source is told apart from a city without companies', async () => {
    mocks.fsq.mockRejectedValue(new Error('401'));
    await prospectingCampaign('c1');
    expect(mocks.fsq).toHaveBeenCalledTimes(9);
    expect(mocks.campaign.current.checkpoint.fsqUnavailable).toBe(true);
    expect(mocks.campaign.current.error).toMatch(/Foursquare não respondeu/);
  });

  test('a failure is kept as a failure, never as a search already done', async () => {
    const seen: Array<Record<string, unknown>> = [];
    mocks.fsq.mockImplementation(async () => { seen.push({ ...mocks.campaign.current.checkpoint }); throw new Error('timeout'); });
    await prospectingCampaign('c1');
    expect(seen[2]).toMatchObject({ fsqCity: 'sao paulo, sp', fsqAttempts: 2 });
    expect(mocks.campaign.current.checkpoint).toMatchObject({ fsqFailStreak: 3, fsqUnavailable: true, apifyCompleted: true });
    expect(mocks.campaign.current.checkpoint.fsqSearch).toBeUndefined();
    expect(mocks.campaign.current.checkpoint.fsqCities).toBeUndefined();
  });

  test('one run stops after a few cities and leaves the others for a later round', async () => {
    mocks.apifyEnabled.current = false;
    setup({ checkpoint: { areas: [], nationalFallbackUsed: true, nationalSearchVersion: 7 } });
    mocks.fsq.mockResolvedValue([]);
    await prospectingCampaign('c1');
    expect(mocks.fsq).toHaveBeenCalledTimes(8);
    expect(mocks.campaign.current.checkpoint.fsqCities).toHaveLength(8);
    expect(mocks.campaign.current.checkpoint.fsqSearch).toBeUndefined();
  });

  test('a research saved before this change does not ask Foursquare again', async () => {
    setup({ criteria: { automatic: true, lockCity: true }, checkpoint: { areas: [], fsqSearch: 2, apifyAttempted: true, apifyRunId: 'run-1' } });
    await prospectingCampaign('c1');
    expect(mocks.fsq).not.toHaveBeenCalled();
    expect(mocks.apifyStart).not.toHaveBeenCalled();
    expect(mocks.campaign.current.status).toBe('COMPLETED');
  });

  test('Google Maps is asked once, for at most 20 places', async () => {
    setup({ maxCandidates: 15, criteria: { automatic: true, lockCity: true, pinnedCity: true } });
    mocks.fsq.mockResolvedValue([]);
    await prospectingCampaign('c1');
    expect(mocks.apifyStart).toHaveBeenCalledTimes(1);
    expect(mocks.apifyStart).toHaveBeenCalledWith(expect.objectContaining({ maxPlaces: 20 }));
  });

  test('well documented companies come before the ones with only a phone and an address', async () => {
    setup({ maxCandidates: 2 });
    mocks.fsq.mockResolvedValue([place('bare'), place('site', { website: 'https://a.example' }), place('full', { website: 'https://b.example' })]);
    await prospectingCampaign('c1');
    expect(mocks.saved.map(({ osmId }) => osmId)).toEqual(['fsq/site', 'fsq/full']);
  });

  test('a name does not confirm the niche when the category is clearly something else', async () => {
    setup({ niche: 'advocacia', criteria: { automatic: true, lockCity: true, pinnedCity: true } });
    mocks.fsq.mockResolvedValue([place('bar', { name: 'Bar Advocacia', category: 'Bar' }), place('law', { name: 'Lima Advocacia', category: 'Office' })]);
    await prospectingCampaign('c1');
    expect(mocks.saved.map(({ osmId }) => osmId)).toEqual(['fsq/law']);
  });

  test('a company with only a site and an address stays out of the daily list, as with the other sources', async () => {
    setup({ criteria: { automatic: true, lockCity: true, pinnedCity: true } });
    mocks.fsq.mockResolvedValue([place('site', { phone: null, website: 'https://a.example' }), place('phone')]);
    await prospectingCampaign('c1');
    expect(mocks.saved.map(({ osmId }) => osmId)).toEqual(['fsq/phone']);
  });

  test('an open base that did not answer is still named after the research ends', async () => {
    mocks.apifyEnabled.current = false;
    setup({ criteria: { automatic: true, lockCity: true, pinnedCity: false }, checkpoint: { areas: [], fsqSearch: 2, fsqCities: ['sao paulo, sp'], openBaseUnavailable: true, nationalFallbackUsed: true, nationalSearchVersion: 7 } });
    await prospectingCampaign('c1');
    expect(mocks.campaign.current.checkpoint.openBaseUnavailable).toBe(true);
  });
});
