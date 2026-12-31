import { beforeEach, describe, expect, test, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  dismissed: new Set<string>(),
  found: [] as Array<Record<string, unknown>>,
  fsq: true
}));

vi.mock('../../lib/paid-search', () => ({ takePaidSearch: async () => true }));
vi.mock('../../lib/auth', () => ({ getCurrentUser: async () => ({ id: `member-${mocks.fsq}` }) }));
vi.mock('../../lib/db', () => ({ prisma: {
  researchDismissal: {
    upsert: async ({ create }: { create: { osmId: string } }) => mocks.dismissed.add(create.osmId),
    findMany: async () => [...mocks.dismissed].map((osmId) => ({ osmId }))
  },
  lead: { findMany: async () => [] }
} }));
vi.mock('../../lib/osm', () => ({
  createOsmSearchService: () => ({ resolveSearchBounds: async () => ({ west: -44.2, south: -22.6, east: -44, north: -22.4 }) }),
  isGenericBusinessName: () => false
}));
vi.mock('../../lib/fsq-places', () => ({
  isFsqEnabled: () => mocks.fsq,
  fsqRule: () => null,
  searchFsqByName: async () => mocks.found,
  searchFsqByNiche: async () => mocks.found
}));
vi.mock('../../lib/research/apify-google-places', () => ({
  isApifyGooglePlacesEnabled: () => !mocks.fsq,
  searchApifyGooglePlacesByName: async () => mocks.found
}));
// Once everything is dismissed the route asks the next source; none of them may leave the machine.
vi.mock('../../lib/overture-query', () => ({ searchOvertureArea: async () => ({ businesses: [], hitLimit: false }) }));
vi.mock('../../lib/site-contacts', () => ({ addSiteContacts: async (businesses: unknown[]) => businesses }));

import { POST } from '../../app/api/research/dismissals/route';
import { GET } from '../../app/api/search/route';

const search = async () => {
  const response = await GET(new Request('http://localhost/api/search?businessName=Padaria&region=Rio%20de%20Janeiro%2C%20RJ'));
  return (await response.json() as { businesses: Array<{ osmId: string }> }).businesses.map(({ osmId }) => osmId);
};

describe('a dismissed result', () => {
  beforeEach(() => mocks.dismissed.clear());

  test.each([
    ['Foursquare', true, 'fsq/4b5e1c2ef964a520'],
    ['Google Maps', false, 'apify/ChIJN1t_tDeuEmsRUsoyG83frY4']
  ])('from %s does not come back in a new search', async (source, fsq, osmId) => {
    mocks.fsq = fsq;
    mocks.found = [{ osmId, name: 'Padaria Central', source, phone: '+5524999999999', website: null, instagram: null, whatsapp: null, address: null, category: 'Padaria' }];
    expect(await search()).toEqual([osmId]);

    const dismissal = await POST(new Request('http://localhost/api/research/dismissals', { method: 'POST', body: JSON.stringify({ osmId }) }));

    expect(dismissal.status).toBe(204);
    expect(await search()).toEqual([]);
  });
});
