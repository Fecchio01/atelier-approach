import { waitForSleep } from '@workflow/vitest';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';
import { getRun, start } from 'workflow/api';

// Read outside the company scope: the workflow has to find the company on its own.
import { unscopedPrisma as prisma } from '@/lib/db';
import { AUTONOMOUS_CAMPAIGN_OWNER_ID } from '@/lib/research/autonomous';
import { prospectingCampaign } from './prospecting';

const KEY = 'prospecting-workflow-test';
const fsqRows = vi.fn<(sql: string) => Promise<Array<Record<string, unknown>>>>();
const requests: string[] = [];

const fsqPlace = (index: number) => ({
  fsq_place_id: `${KEY}-${index}`, name: `Barbearia Navalha ${index}`, address: `Rua das Flores, ${index}`, locality: 'Campinas', region: 'SP',
  tel: `(19) 98888-${1000 + index}`, website: null, instagram: `navalha${index}`, latitude: -22.9, longitude: -47.06,
  category: '[Business and Professional Services > Barbershop]'
});
const mapsPlace = (index: number) => ({
  placeId: `${KEY}-${index}`, title: `Barbearia Tesoura ${index}`, categoryName: 'Barbearia', address: `Avenida Brasil, ${index}, Campinas - SP`,
  phone: `(19) 97777-${1000 + index}`, location: { lat: -22.91, lng: -47.07 }
});

async function wake(run: Awaited<ReturnType<typeof start>>) {
  const sleepId = await waitForSleep(run);
  await getRun(run.runId).wakeUp({ correlationIds: [sleepId] });
}

async function clean() {
  await prisma.researchCampaign.deleteMany({ where: { idempotencyKey: { startsWith: KEY } } });
  await prisma.prospectCandidate.deleteMany({ where: { externalId: { contains: KEY } } });
}

describe('daily research from start to finish', () => {
  beforeEach(async () => {
    await clean();
    fsqRows.mockReset();
    requests.length = 0;
    vi.stubGlobal('fsqRows', fsqRows);
    const real = globalThis.fetch;
    vi.stubGlobal('fetch', async (input: RequestInfo | URL, init?: RequestInit) => {
      const url = new URL(input instanceof Request ? input.url : String(input));
      if (['localhost', '127.0.0.1'].includes(url.hostname)) return real(input, init);
      requests.push(`${init?.method ?? 'GET'} ${url.hostname}${url.pathname}`);
      if (url.hostname === 'nominatim.openstreetmap.org') return Response.json([{ lat: '-22.9', lon: '-47.06', boundingbox: ['-23.1', '-22.7', '-47.3', '-46.9'] }]);
      if (url.pathname.endsWith('/runs')) return Response.json({ data: { id: 'run-of-the-day' } });
      if (url.pathname.includes('/actor-runs/')) return Response.json({ data: { status: 'SUCCEEDED', defaultDatasetId: 'places' } });
      if (url.pathname.includes('/datasets/')) return Response.json(Array.from({ length: 12 }, (_, index) => mapsPlace(index)));
      throw new Error(`Unexpected request to ${url.hostname}`);
    });
  });
  afterEach(async () => {
    vi.unstubAllGlobals();
    await clean();
  });

  const createCampaign = (name: string) => prisma.researchCampaign.create({ data: {
    ownerId: AUTONOMOUS_CAMPAIGN_OWNER_ID, idempotencyKey: `${KEY}:${name}`, requestFingerprint: name, name: 'Barbearias em Campinas',
    niche: 'barbearia', region: 'Campinas, SP', city: 'Campinas', maxCandidates: 10, status: 'RUNNING',
    criteria: { automatic: true, lockCity: true }, checkpoint: { areas: [] }
  } });

  test('a slow Foursquare is tried again, other cities are searched and Google Maps completes the ten companies', async () => {
    fsqRows.mockRejectedValueOnce(new Error('A consulta Foursquare excedeu o tempo limite.'))
      .mockResolvedValue([1, 2, 3, 4].map(fsqPlace));
    const campaign = await createCampaign('completa');

    const run = await start(prospectingCampaign, [campaign.id]);
    await wake(run);
    await wake(run);
    await expect(run.returnValue).resolves.toEqual({ completed: true, status: 'COMPLETED' });

    const saved = await prisma.researchCampaign.findUniqueOrThrow({ where: { id: campaign.id }, include: { candidates: { include: { candidate: true } } } });
    expect(saved).toMatchObject({ status: 'COMPLETED', candidateCount: 10, error: null });
    const sources = saved.candidates.map(({ candidate }) => candidate.source);
    expect(sources.filter((source) => source === 'Foursquare')).toHaveLength(4);
    expect(sources.filter((source) => source === 'Google Maps (Apify)')).toHaveLength(6);
    // The answer that failed, then Campinas and seven other cities before anything is paid.
    expect(fsqRows).toHaveBeenCalledTimes(9);
    // Paid only once.
    expect(requests.filter((request) => request.startsWith('POST'))).toHaveLength(1);
  });

  test('ten companies from Foursquare end the day without a paid search', async () => {
    fsqRows.mockResolvedValue(Array.from({ length: 30 }, (_, index) => fsqPlace(index)));
    const campaign = await createCampaign('gratuita');

    const run = await start(prospectingCampaign, [campaign.id]);
    await expect(run.returnValue).resolves.toEqual({ completed: true, status: 'COMPLETED' });

    expect((await prisma.researchCampaign.findUniqueOrThrow({ where: { id: campaign.id } })).candidateCount).toBe(10);
    expect(requests.some((request) => request.includes('apify'))).toBe(false);
  });
});
