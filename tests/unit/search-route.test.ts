import { beforeEach, describe, expect, test, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  getCurrentUser: vi.fn(),
  startSearch: vi.fn(),
  continueSearch: vi.fn(),
  resolveSearchBounds: vi.fn(),
  createOsmSearchService: vi.fn(),
  isGenericBusinessName: (name: string) => new Set([
    'auto repair', 'automotive repair', 'auto center', 'oficina mecanica',
    'lavagem automotiva', 'centro de estetica automotiva', 'cafeteria', 'cafe', 'coffee shop', 'hospital'
  ]).has(name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase()),
  searchOvertureArea: vi.fn(),
  planOvertureSearchAreas: vi.fn(),
  splitOvertureSearchArea: vi.fn(),
  enrichOvertureBusinesses: vi.fn()
}));

vi.mock('../../lib/auth', () => ({ getCurrentUser: mocks.getCurrentUser }));
vi.mock('../../lib/osm', () => {
  mocks.createOsmSearchService.mockReturnValue({
    startSearch: mocks.startSearch,
    continueSearch: mocks.continueSearch,
    resolveSearchBounds: mocks.resolveSearchBounds
  });

  return {
    createOsmSearchService: mocks.createOsmSearchService,
    isGenericBusinessName: mocks.isGenericBusinessName
  };
});
vi.mock('../../lib/overture-query', () => ({ searchOvertureArea: mocks.searchOvertureArea }));
vi.mock('../../lib/overture', async (importOriginal) => ({
  ...await importOriginal<typeof import('../../lib/overture')>(),
  planOvertureSearchAreas: mocks.planOvertureSearchAreas,
  splitOvertureSearchArea: mocks.splitOvertureSearchArea
}));
vi.mock('../../lib/prospect-enrichment', () => ({ enrichOvertureBusinesses: mocks.enrichOvertureBusinesses }));

import { GET } from '../../app/api/search/route';
import { prisma } from '../../lib/db';
import type { ExternalBusiness } from '../../lib/osm';

// Pages are served by the stubbed fetch; the address rules have their own tests in safe-fetch.
vi.mock('../../lib/safe-fetch', () => ({ safeFetch: (url: string) => fetch(url, { redirect: 'manual' }) }));

const DEFAULT_BOUNDS = { west: -44.2, south: -22.6, east: -44, north: -22.4 };
const FIRST_AREA = { ...DEFAULT_BOUNDS, depth: 0 };
const SECOND_AREA = { west: -44.4, south: -22.8, east: -44.2, north: -22.6, depth: 0 };

function business(id: string, name: string, fields: Partial<ExternalBusiness> = {}): ExternalBusiness {
  return {
    osmId: `overture/${id}`,
    name,
    phone: null,
    website: null,
    instagram: null,
    whatsapp: null,
    address: 'Rua das Flores, 45, Volta Redonda, RJ',
    category: 'automotive_repair',
    latitude: -22.5,
    longitude: -44.07,
    source: 'Overture',
    ...fields
  };
}

function request(params = 'niche=est%C3%A9tica%20automotiva&region=Rio%20de%20Janeiro') {
  return new Request(`http://localhost/api/search?${params}`);
}

describe('GET /api/search', () => {
  beforeEach(async () => {
    await prisma.activity.deleteMany();
    await prisma.followUp.deleteMany();
    await prisma.lead.deleteMany();
    vi.spyOn(prisma.researchDismissal, 'findMany').mockResolvedValue([]);
    mocks.getCurrentUser.mockReset().mockResolvedValue({ id: `search-user-${crypto.randomUUID()}` });
    mocks.startSearch.mockReset();
    mocks.continueSearch.mockReset();
    mocks.resolveSearchBounds.mockReset().mockResolvedValue(DEFAULT_BOUNDS);
    mocks.searchOvertureArea.mockReset().mockResolvedValue({ businesses: [], hitLimit: false });
    mocks.enrichOvertureBusinesses.mockReset().mockImplementation(async (businesses: ExternalBusiness[]) => businesses.map((business) => ({
      ...business,
      phone: business.phone ?? '+5511999999999',
      phoneSource: 'site oficial verificado'
    })));
    mocks.planOvertureSearchAreas.mockReset().mockReturnValue([FIRST_AREA]);
    mocks.splitOvertureSearchArea.mockReset().mockReturnValue([]);
  });

  test('returns only real Overture records and never uses OSM business search', async () => {
    mocks.searchOvertureArea.mockResolvedValue({
      businesses: [business('gers-1', 'Auto Brilho Volta Redonda', { phone: '+5524999999999' })],
      hitLimit: false
    });

    const response = await GET(request());

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({
      businesses: [{ osmId: 'overture/gers-1', name: 'Auto Brilho Volta Redonda', source: 'Overture' }],
      hasMore: false
    });
    expect(mocks.startSearch).not.toHaveBeenCalled();
    expect(mocks.continueSearch).not.toHaveBeenCalled();
  });

  test('leaves out the neighbouring cities and the second record of a company, also on the next page', async () => {
    const square = [[-44.2, -22.6], [-44, -22.6], [-44, -22.4], [-44.2, -22.4], [-44.2, -22.6]];
    mocks.resolveSearchBounds.mockResolvedValue({ ...DEFAULT_BOUNDS, outline: { city: 'Volta Redonda', polygons: [[square]] } });
    mocks.planOvertureSearchAreas.mockReturnValue([FIRST_AREA, SECOND_AREA]);
    const inCity = Array.from({ length: 5 }, (_, index) => business(`in-${index}`, `Oficina ${index}`));
    mocks.searchOvertureArea
      .mockResolvedValueOnce({ businesses: [
        business('neighbour', 'Oficina Vizinha', { longitude: -43.9, address: 'Rua A, 1, Pinheiral, RJ' }),
        business('short', 'Oficina Lobo', { address: 'Av. Lobo Júnior, 1374, Volta Redonda, RJ', latitude: -22.5 }),
        business('long', 'Oficina Lobo', { address: 'Avenida Lobo Júnior, 1374, Volta Redonda, RJ', latitude: -22.503 }),
        ...inCity
      ], hitLimit: false })
      .mockResolvedValueOnce({ businesses: [
        business('neighbour-2', 'Outra Vizinha', { longitude: -44.3 }),
        business('long-2', 'Oficina Lobo', { address: 'Avenida Lobo Júnior, 1374', latitude: -22.504 }),
        business('new', 'Oficina Nova')
      ], hitLimit: false });

    const first = await (await GET(request('niche=oficina&region=Rio%20de%20Janeiro%2C%20RJ&city=Volta%20Redonda'))).json();
    expect(first.businesses.map(({ osmId }: { osmId: string }) => osmId).sort())
      .toEqual(['overture/in-0', 'overture/in-1', 'overture/in-2', 'overture/in-3', 'overture/in-4', 'overture/short']);

    const next = await (await GET(request(`searchId=${first.searchId}`))).json();
    expect(next.businesses.map(({ osmId }: { osmId: string }) => osmId)).toEqual(['overture/new']);
  });

  test('a search over a whole state leaves out the companies of the neighbouring states, also on the next page', async () => {
    mocks.planOvertureSearchAreas.mockReturnValue([FIRST_AREA, SECOND_AREA]);
    mocks.searchOvertureArea
      .mockResolvedValueOnce({ businesses: [
        business('mg', 'Oficina Mineira', { address: 'Rua A, 1, Juiz de Fora, MG, Brasil' }),
        ...Array.from({ length: 5 }, (_, index) => business(`rj-${index}`, `Oficina ${index}`, { address: `Rua B, ${index}, Itaperuna, RJ, Brasil` }))
      ], hitLimit: false })
      .mockResolvedValueOnce({ businesses: [
        business('sp', 'Oficina Paulista', { address: 'Rua C, 1, Bananal, SP, Brasil' }),
        business('rj-next', 'Oficina Nova', { address: 'Rua D, 1, Resende, RJ, Brasil' })
      ], hitLimit: false });

    const first = await (await GET(request('niche=oficina&region=Rio%20de%20Janeiro%2C%20RJ'))).json();
    expect(first.businesses).toHaveLength(5);
    expect(first.businesses.map(({ osmId }: { osmId: string }) => osmId)).not.toContain('overture/mg');

    const next = await (await GET(request(`searchId=${first.searchId}`))).json();
    expect(next.businesses.map(({ osmId }: { osmId: string }) => osmId)).toEqual(['overture/rj-next']);
  });

  test('keeps the prospect and its Instagram when no phone number can be verified', async () => {
    mocks.searchOvertureArea.mockResolvedValue({
      businesses: [business('unverified', 'Oficina sem telefone validado', {
        phone: '+5524999999999', instagram: 'https://instagram.com/oficina-unverified'
      })],
      hitLimit: false
    });
    mocks.enrichOvertureBusinesses.mockImplementationOnce(async (businesses: ExternalBusiness[]) => businesses.map((business) => ({
      ...business, phone: null, phoneSource: null, whatsapp: null
    })));

    const response = await GET(request());

    await expect(response.json()).resolves.toMatchObject({
      businesses: [{
        osmId: 'overture/unverified',
        phone: null,
        whatsapp: null,
        instagram: 'https://instagram.com/oficina-unverified',
        latitude: -22.5,
        longitude: -44.07
      }]
    });
  });

  test('does not disguise Overture failures by returning OpenStreetMap businesses', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    mocks.startSearch.mockResolvedValue({
      businesses: [business('osm-fallback', 'Empresa que não deve aparecer', { source: 'OpenStreetMap' })],
      searchId: 'osm-fallback',
      hasMore: false
    });
    mocks.searchOvertureArea.mockRejectedValue(new Error('Overture unavailable'));

    try {
      const response = await GET(request());

      expect(response.status).toBe(503);
      expect(mocks.startSearch).not.toHaveBeenCalled();
      await expect(response.json()).resolves.toMatchObject({ error: expect.stringContaining('Overture') });
    } finally {
      log.mockRestore();
    }
  });

  test('logs the failing Overture area and original error for production diagnosis', async () => {
    const log = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    mocks.searchOvertureArea.mockRejectedValue(new Error('extension directory is read-only'));

    try {
      const response = await GET(request());

      expect(response.status).toBe(503);
      expect(log).toHaveBeenCalledWith('[api/search] Overture area query failed', {
        area: FIRST_AREA,
        error: expect.objectContaining({ name: 'Error', message: 'extension directory is read-only' })
      });
    } finally {
      log.mockRestore();
    }
  });

  test('reports when region bounds cannot be resolved instead of switching data sources', async () => {
    mocks.resolveSearchBounds.mockRejectedValue(new Error('Geocoder unavailable'));

    const response = await GET(request());

    expect(response.status).toBe(503);
    expect(mocks.startSearch).not.toHaveBeenCalled();
    await expect(response.json()).resolves.toMatchObject({ error: expect.stringContaining('limites dessa região') });
  });

  test('filters generic category labels from Overture results but keeps named businesses', async () => {
    mocks.searchOvertureArea.mockResolvedValue({
      businesses: [
        business('generic', 'Oficina Mecânica'),
        business('generic-cafe', 'Cafeteria'),
        business('wash', 'Lavagem automotiva'),
        business('named', 'Centro de Estética Automotiva LK')
      ],
      hitLimit: false
    });

    const response = await GET(request());

    await expect(response.json()).resolves.toMatchObject({
      businesses: [{ osmId: 'overture/named', name: 'Centro de Estética Automotiva LK' }]
    });
  });

  test('paginates Overture results without repeating records', async () => {
    const firstPage = Array.from({ length: 65 }, (_, index) => business(`rio-${index}`, `Estética Rio ${index}`));
    const secondArea = Array.from({ length: 7 }, (_, index) => business(`sp-${index}`, `Oficina São Paulo ${index}`, {
      latitude: -23.55, longitude: -46.63
    }));
    mocks.planOvertureSearchAreas.mockReturnValue([FIRST_AREA, SECOND_AREA]);
    mocks.searchOvertureArea
      .mockResolvedValueOnce({ businesses: firstPage, hitLimit: false })
      .mockResolvedValueOnce({ businesses: secondArea, hitLimit: false });

    const firstResponse = await GET(request('niche=est%C3%A9tica%20automotiva&national=true'));
    const first = await firstResponse.json() as { businesses: ExternalBusiness[]; searchId: string; hasMore: boolean };
    const second = await (await GET(request(`searchId=${first.searchId}`))).json() as typeof first;
    const third = await (await GET(request(`searchId=${first.searchId}`))).json() as typeof first;

    expect(first.businesses).toHaveLength(60);
    expect(second.businesses).toHaveLength(5);
    expect(third.businesses).toHaveLength(7);
    expect([...first.businesses, ...second.businesses, ...third.businesses].every(({ source }) => source === 'Overture')).toBe(true);
    expect(new Set([...first.businesses, ...second.businesses, ...third.businesses].map(({ osmId }) => osmId)).size).toBe(72);
    expect(third.hasMore).toBe(false);
    expect(mocks.startSearch).not.toHaveBeenCalled();
  });

  test('persists progressive search state and only allows its owner to continue it', async () => {
    const ownerId = `search-owner-${crypto.randomUUID()}`;
    mocks.getCurrentUser.mockResolvedValue({ id: ownerId });
    mocks.planOvertureSearchAreas.mockReturnValue([FIRST_AREA, SECOND_AREA]);
    mocks.searchOvertureArea.mockResolvedValueOnce({
      businesses: Array.from({ length: 65 }, (_, index) => business(`persist-${index}`, `Oficina ${index}`)),
      hitLimit: false
    });

    const firstResponse = await GET(request('niche=est%C3%A9tica%20automotiva&national=true'));
    const first = await firstResponse.json() as { searchId: string; businesses: ExternalBusiness[] };
    const persisted = await prisma.$queryRaw<Array<{ ownerId: string }>>`
      SELECT "ownerId" FROM "ResearchSearchSession" WHERE "id" = ${first.searchId}
    `;

    expect(persisted).toEqual([{ ownerId }]);
    expect(first.businesses).toHaveLength(60);

    mocks.getCurrentUser.mockResolvedValue({ id: 'different-owner' });
    const otherUserResponse = await GET(request(`searchId=${first.searchId}`));

    expect(otherUserResponse.status).toBe(410);
    expect(mocks.searchOvertureArea).toHaveBeenCalledTimes(1);
  });

  test('suppresses duplicate Overture listings for the same named location across areas', async () => {
    const repeatedListing = business('orange-original', 'Orange Car Wash', { latitude: -22.9, longitude: -43.2 });
    mocks.planOvertureSearchAreas.mockReturnValue([FIRST_AREA, SECOND_AREA]);
    mocks.searchOvertureArea
      .mockResolvedValueOnce({
        businesses: [repeatedListing, ...Array.from({ length: 4 }, (_, index) => business(`initial-${index}`, `Oficina Inicial ${index}`))],
        hitLimit: false
      })
      .mockResolvedValueOnce({
        businesses: [
          business('orange-duplicate', 'Orange Car Wash', { latitude: -22.9, longitude: -43.2 }),
          ...Array.from({ length: 5 }, (_, index) => business(`next-${index}`, `Oficina Nova ${index}`, {
            latitude: -22.7 - index / 100,
            longitude: -44.1
          }))
        ],
        hitLimit: false
      });

    const first = await (await GET(request())).json() as { businesses: ExternalBusiness[]; searchId: string };
    const next = await (await GET(request(`searchId=${first.searchId}`))).json() as { businesses: ExternalBusiness[] };

    expect(first.businesses.filter(({ name }) => name === 'Orange Car Wash')).toHaveLength(1);
    expect(next.businesses.some(({ name }) => name === 'Orange Car Wash')).toBe(false);
    expect(next.businesses.map(({ osmId }) => osmId)).toEqual(Array.from({ length: 5 }, (_, index) => `overture/next-${index}`));
  });

  test('omits prospects dismissed by the current owner from the initial page', async () => {
    const ownerId = `dismissed-owner-${crypto.randomUUID()}`;
    mocks.getCurrentUser.mockResolvedValue({ id: ownerId });
    const findDismissals = vi.spyOn(prisma.researchDismissal, 'findMany')
      .mockResolvedValue([{ osmId: 'overture/dismissed-initial' }] as never);
    mocks.searchOvertureArea.mockResolvedValue({
      businesses: [business('dismissed-initial', 'Prospect descartado'), business('visible-initial', 'Prospect mantido')],
      hitLimit: false
    });

    const response = await GET(request());

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({
      businesses: [{ osmId: 'overture/visible-initial', name: 'Prospect mantido' }]
    });
    expect(findDismissals).toHaveBeenCalledWith({
      where: { ownerId, osmId: { in: ['overture/dismissed-initial', 'overture/visible-initial'] } },
      select: { osmId: true }
    });
  });

  test('omits a prospect dismissed after the first page from the same progressive search', async () => {
    const ownerId = `progressive-dismissed-owner-${crypto.randomUUID()}`;
    mocks.getCurrentUser.mockResolvedValue({ id: ownerId });
    let dismissed: { osmId: string }[] = [];
    vi.spyOn(prisma.researchDismissal, 'findMany').mockImplementation(() => Promise.resolve(dismissed) as never);
    mocks.planOvertureSearchAreas.mockReturnValue([FIRST_AREA, SECOND_AREA]);
    mocks.searchOvertureArea
      .mockResolvedValueOnce({
        businesses: [
          ...Array.from({ length: 60 }, (_, index) => business(`initial-page-${index}`, `Empresa A ${String(index).padStart(2, '0')}`)),
          business('queued-dismissal', 'Z Empresa descartada'),
          ...Array.from({ length: 4 }, (_, index) => business(`queued-${index}`, `Z Empresa restante ${index}`))
        ],
        hitLimit: false
      })
      .mockResolvedValueOnce({
        businesses: Array.from({ length: 5 }, (_, index) => business(`continuation-${index}`, `Prospect seguinte ${index}`)),
        hitLimit: false
      });

    const initial = await (await GET(request('niche=est%C3%A9tica%20automotiva&national=true'))).json() as {
      businesses: ExternalBusiness[];
      searchId: string;
    };
    dismissed = [{ osmId: 'overture/queued-dismissal' }];
    const nextPage = await (await GET(request(`searchId=${initial.searchId}`))).json() as {
      businesses: ExternalBusiness[];
      hasMore: boolean;
    };

    expect(initial.businesses).toHaveLength(60);
    expect(nextPage.businesses.map(({ osmId }) => osmId)).toEqual(expect.arrayContaining(
      Array.from({ length: 5 }, (_, index) => `overture/continuation-${index}`)
    ));
    expect(nextPage.businesses.some(({ osmId }) => osmId === 'overture/queued-dismissal')).toBe(false);
    expect(nextPage.hasMore).toBe(false);
  });

  test('does not hide a prospect dismissed only by another owner', async () => {
    const ownerId = `current-owner-${crypto.randomUUID()}`;
    const otherOwnerId = `different-owner-${crypto.randomUUID()}`;
    mocks.getCurrentUser.mockResolvedValue({ id: ownerId });
    const findDismissals = vi.spyOn(prisma.researchDismissal, 'findMany').mockImplementation((query) => Promise.resolve(
      query?.where?.ownerId === otherOwnerId
        ? [{ osmId: 'overture/other-owner-dismissal' }]
        : []
    ) as never);
    mocks.searchOvertureArea.mockResolvedValue({
      businesses: [business('other-owner-dismissal', 'Prospect de outro usuário')],
      hitLimit: false
    });

    const response = await GET(request());

    await expect(response.json()).resolves.toMatchObject({
      businesses: [{ osmId: 'overture/other-owner-dismissal' }]
    });
    expect(findDismissals).toHaveBeenCalledWith({
      where: { ownerId, osmId: { in: ['overture/other-owner-dismissal'] } },
      select: { osmId: true }
    });
  });

  test('does not return Overture businesses already registered as CRM leads', async () => {
    await prisma.lead.create({ data: { osmId: 'overture/registered' } });
    mocks.searchOvertureArea.mockResolvedValue({
      businesses: [business('registered', 'Já cadastrado'), business('new', 'Novo prospect')],
      hitLimit: false
    });

    const response = await GET(request());

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({
      businesses: [{ osmId: 'overture/new', name: 'Novo prospect' }]
    });
  });

  test('applies search filters and includes already-worked Overture companies when requested', async () => {
    const workedLead = await prisma.lead.create({ data: { osmId: 'overture/worked' } });
    mocks.searchOvertureArea.mockResolvedValue({
      businesses: [
        business('worked', 'Oficina já trabalhada', {
          phone: '+55 19 99999-0000', instagram: '@oficina',
          address: 'Rua das Flores, 45, Campinas', latitude: -22.9, longitude: -47.06
        }),
        business('no-digital', 'Sem presença digital', { phone: '+55 19 97777-0000' })
      ],
      hitLimit: false
    });

    const response = await GET(request('niche=oficina&region=Campinas&phoneOnly=true&digitalPresence=true&includeWorked=true'));

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({
      businesses: [expect.objectContaining({
        osmId: 'overture/worked',
        alreadyWorked: true,
        crmHref: `/crm?lead=${workedLead.id}`,
        address: 'Rua das Flores, 45, Campinas',
        latitude: -22.9,
        longitude: -47.06,
        phone: '+55 19 99999-0000',
        website: null,
        instagram: '@oficina'
      })]
    });
  });

  test('passes the selected niche and business name to Overture, with name taking precedence', async () => {
    mocks.searchOvertureArea.mockResolvedValue({ businesses: [], hitLimit: false });

    await GET(request('niche=barbearia&businessName=Barbearia%20do%20Jo%C3%A3o&region=Rio%20de%20Janeiro'));

    expect(mocks.searchOvertureArea).toHaveBeenCalledWith(FIRST_AREA, expect.objectContaining({
      niche: 'barbearia',
      businessName: 'Barbearia do João'
    }), expect.any(Number));
  });

  test('allows a name-only lookup and uses it across unrelated categories', async () => {
    mocks.searchOvertureArea.mockResolvedValue({
      businesses: [business('named-barber', 'Barbearia do João', { category: 'barber_shop' })],
      hitLimit: false
    });

    const response = await GET(request('businessName=Barbearia%20do%20Jo%C3%A3o&region=Rio%20de%20Janeiro'));

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({ businesses: [{ name: 'Barbearia do João' }] });
    expect(mocks.searchOvertureArea).toHaveBeenCalledWith(FIRST_AREA, expect.objectContaining({
      businessName: 'Barbearia do João'
    }), expect.any(Number));
  });

  test('filters unrelated categories from the API response for a custom niche', async () => {
    mocks.searchOvertureArea.mockResolvedValue({
      businesses: [
        business('barber', 'Barbearia do Bairro', { category: 'barber_shop' }),
        business('repair', 'Oficina do Bairro', { category: 'automotive_repair' })
      ],
      hitLimit: false
    });

    const response = await GET(request('niche=barbearia&region=Rio%20de%20Janeiro'));

    await expect(response.json()).resolves.toMatchObject({
      businesses: [{ name: 'Barbearia do Bairro' }]
    });
  });

  test('preserves CRM filters while loading the next Overture area', async () => {
    await prisma.lead.create({ data: { osmId: 'overture/worked-next' } });
    mocks.planOvertureSearchAreas.mockReturnValue([FIRST_AREA, SECOND_AREA]);
    mocks.searchOvertureArea
      .mockResolvedValueOnce({ businesses: Array.from({ length: 5 }, (_, index) => business(`initial-${index}`, `Inicial ${index}`)), hitLimit: false })
      .mockResolvedValueOnce({ businesses: [business('worked-next', 'Já trabalhado'), business('new-next', 'Novo')], hitLimit: false });

    const first = await (await GET(request('niche=oficina&region=Campinas&includeWorked=false'))).json() as { searchId: string };
    const response = await GET(request(`searchId=${first.searchId}`));

    expect(response.status).toBe(200);
    await expect(response.json()).resolves.toMatchObject({
      businesses: [{ osmId: 'overture/new-next', name: 'Novo' }],
      hasMore: false
    });
  });

  test('limits repeated searches from the same authenticated user', async () => {
    mocks.getCurrentUser.mockResolvedValue({ id: 'rate-limit-user' });
    const makeRequest = () => request();

    for (let attempt = 0; attempt < 5; attempt += 1) {
      expect((await GET(makeRequest())).status).toBe(200);
    }

    const response = await GET(makeRequest());

    expect(response.status).toBe(429);
    await expect(response.json()).resolves.toEqual({
      error: 'Muitas buscas em pouco tempo. Aguarde um minuto antes de tentar novamente.'
    });
    expect(mocks.startSearch).not.toHaveBeenCalled();
  });

  test('expires a search session when the client supplies an unknown search id', async () => {
    const response = await GET(request('searchId=expired-search-id'));

    expect(response.status).toBe(410);
    await expect(response.json()).resolves.toEqual({
      error: 'Sua busca expirou. Inicie uma nova pesquisa para continuar.'
    });
  });
});
