import { beforeEach, describe, expect, test, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ overture: vi.fn(), maps: vi.fn(), paid: vi.fn() }));
const fsq = vi.hoisted(() => ({ enabled: false, search: vi.fn(), niche: vi.fn() }));
// A new user per request keeps the search rate limit out of the way.
let requests = 0;

vi.mock('../../lib/paid-search', async (original) => ({ ...await original<typeof import('../../lib/paid-search')>(), takePaidSearch: mocks.paid }));
vi.mock('../../lib/auth', () => ({ getCurrentUser: async () => ({ id: `ana-${requests += 1}` }) }));
vi.mock('../../lib/db', () => ({ prisma: {
  researchDismissal: { findMany: async () => [] }, lead: { findMany: async () => [] },
  researchSearchSession: { deleteMany: async () => ({}), create: async () => ({}) }
} }));
vi.mock('../../lib/osm', async (importOriginal) => ({
  ...await importOriginal<typeof import('../../lib/osm')>(),
  createOsmSearchService: () => ({ resolveSearchBounds: async () => ({ west: -38.6, south: -13.1, east: -38.3, north: -12.8 }) })
}));
vi.mock('../../lib/overture-query', () => ({ searchOvertureArea: mocks.overture }));
vi.mock('../../lib/fsq-places', () => ({ isFsqEnabled: () => fsq.enabled, searchFsqByName: fsq.search, searchFsqByNiche: fsq.niche, fsqRule: () => ({}) }));
vi.mock('../../lib/research/apify-google-places', () => ({ isApifyGooglePlacesEnabled: () => true, searchApifyGooglePlacesByName: mocks.maps }));
vi.mock('../../lib/research/search-service', () => ({ enrichProspectBatch: async (businesses: unknown[]) => businesses }));

import { GET } from '../../app/api/search/route';

const business = (osmId: string, source: string) => ({ osmId, name: 'Restaurante Donana', phone: null, website: null, instagram: null, source });
const search = () => GET(new Request('http://test/api/search?businessName=donana&region=Bahia%2C+BA&city=Salvador'));

describe('name search', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    fsq.enabled = false;
    mocks.paid.mockResolvedValue(true);
    mocks.overture.mockResolvedValue({ businesses: [business('overture/1', 'Overture')], hitLimit: false });
  });

  test('shows only what Google Maps has, without the open base', async () => {
    mocks.maps.mockResolvedValue([business('apify/1', 'Google Maps (Apify)')]);
    const payload = await (await search()).json();
    expect(payload.businesses.map((item: { osmId: string }) => item.osmId)).toEqual(['apify/1']);
    expect(mocks.overture).not.toHaveBeenCalled();
  });

  test('never offers the open base, even when Google Maps fails', async () => {
    mocks.maps.mockRejectedValue(new Error('timeout'));
    const response = await search();
    expect(response.ok).toBe(false);
    expect(JSON.stringify(await response.json())).not.toContain('overture/1');
  });

  test('a niche search also comes only from Google Maps, whatever the category language', async () => {
    mocks.maps.mockResolvedValue([{ ...business('apify/2', 'Google Maps (Apify)'), name: 'Boutique Maria', category: 'Loja de roupas' }]);
    const payload = await (await GET(new Request('http://test/api/search?niche=Loja+de+roupa&region=Bahia%2C+BA&city=Salvador'))).json();
    expect(payload.businesses.map((item: { osmId: string }) => item.osmId)).toEqual(['apify/2']);
    expect(mocks.overture).not.toHaveBeenCalled();
  });

  test('uses Foursquare for names and only asks Google when it finds nothing', async () => {
    fsq.enabled = true;
    fsq.search.mockResolvedValue([business('fsq/1', 'Foursquare')]);
    expect((await (await search()).json()).businesses[0].osmId).toBe('fsq/1');
    expect(mocks.maps).not.toHaveBeenCalled();

    fsq.search.mockResolvedValue([]);
    mocks.maps.mockResolvedValue([business('apify/1', 'Google Maps (Apify)')]);
    expect((await (await search()).json()).businesses[0].osmId).toBe('apify/1');
  });

  test('a niche search lists everything Foursquare has, without asking Google', async () => {
    fsq.enabled = true;
    fsq.niche.mockResolvedValue(Array.from({ length: 30 }, (_, index) => ({ ...business(`fsq/${index}`, 'Foursquare'), name: `Casa ${index}` })));
    const payload = await (await GET(new Request('http://test/api/search?niche=restaurante&region=Bahia%2C+BA'))).json();

    expect(payload.businesses).toHaveLength(30);
    expect(mocks.maps).not.toHaveBeenCalled();
  });

  test('says so and pays nothing once the company used its searches for the day', async () => {
    mocks.paid.mockResolvedValue(false);
    const response = await search();
    expect(response.status).toBe(429);
    expect((await response.json()).error).toMatch(/limite diário de buscas pagas/i);
    expect(mocks.maps).not.toHaveBeenCalled();
  });

  test('an empty Google Maps answer stays empty', async () => {
    mocks.maps.mockResolvedValue([]);
    expect((await (await search()).json()).businesses).toEqual([]);
  });
});
