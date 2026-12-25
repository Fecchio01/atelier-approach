import { beforeEach, describe, expect, test, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ overture: vi.fn(), maps: vi.fn(), primary: vi.fn() }));
vi.mock('../../lib/auth', () => ({ getCurrentUser: async () => ({ id: 'ana' }) }));
vi.mock('../../lib/tenant', () => ({ isPrimaryOrganization: mocks.primary }));
vi.mock('../../lib/db', () => ({ prisma: {
  researchDismissal: { findMany: async () => [] }, lead: { findMany: async () => [] },
  researchSearchSession: { deleteMany: async () => ({}), create: async () => ({}) }
} }));
vi.mock('../../lib/osm', async (importOriginal) => ({
  ...await importOriginal<typeof import('../../lib/osm')>(),
  createOsmSearchService: () => ({ resolveSearchBounds: async () => ({ west: -38.6, south: -13.1, east: -38.3, north: -12.8 }) })
}));
vi.mock('../../lib/overture-query', () => ({ searchOvertureArea: mocks.overture }));
vi.mock('../../lib/research/apify-google-places', () => ({ isApifyGooglePlacesEnabled: () => true, searchApifyGooglePlacesByName: mocks.maps }));
vi.mock('../../lib/research/search-service', () => ({ enrichProspectBatch: async (businesses: unknown[]) => businesses }));

import { GET } from '../../app/api/search/route';

const business = (osmId: string, source: string) => ({ osmId, name: 'Restaurante Donana', phone: null, website: null, instagram: null, source });
const search = () => GET(new Request('http://test/api/search?businessName=donana&region=Bahia%2C+BA&city=Salvador'));

describe('name search', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.primary.mockResolvedValue(true);
    mocks.overture.mockResolvedValue({ businesses: [business('overture/1', 'Overture')], hitLimit: false });
  });

  test('shows only what Google Maps has, without the open base', async () => {
    mocks.maps.mockResolvedValue([business('apify/1', 'Google Maps (Apify)')]);
    const payload = await (await search()).json();
    expect(payload.businesses.map((item: { osmId: string }) => item.osmId)).toEqual(['apify/1']);
    expect(mocks.overture).not.toHaveBeenCalled();
  });

  test('falls back to the open base when Google Maps fails', async () => {
    mocks.maps.mockRejectedValue(new Error('timeout'));
    const payload = await (await search()).json();
    expect(payload.businesses[0].osmId).toBe('overture/1');
  });
});
