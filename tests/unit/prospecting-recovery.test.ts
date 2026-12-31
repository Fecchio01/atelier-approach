import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

import type { ExternalBusiness } from '../../lib/osm';

type Row = Record<string, any>;
const mocks = vi.hoisted(() => ({
  campaigns: [] as Array<Record<string, any>>, settings: null as Record<string, any> | null, saved: [] as Array<Record<string, any>>,
  fsq: vi.fn(), bounds: vi.fn(), plan: vi.fn(), apifyStart: vi.fn(), apifyGet: vi.fn(), cancelled: [] as string[], started: [] as string[],
  apifyEnabled: { current: true }, fsqEnabled: { current: true }, run: { current: true }, paid: vi.fn()
}));

vi.mock('workflow', () => ({ sleep: async (time: string) => { vi.setSystemTime(Date.now() + Number.parseInt(time, 10) * 1000); } }));
vi.mock('../../lib/paid-search', () => ({ takePaidSearch: mocks.paid }));
vi.mock('../../lib/organization-of', () => ({ organizationOfCampaign: async () => 'arvello' }));
vi.mock('../../lib/db', () => {
  const apply = (row: Row, data: Row) => {
    for (const [key, value] of Object.entries(data)) {
      row[key] = value && typeof value === 'object' && 'increment' in value ? row[key] + value.increment : value;
    }
    row.updatedAt = new Date();
  };
  const matches = (row: Row, where: Row) => ['id', 'status', 'checkpointVersion', 'workflowRunId'].every((key) => where[key] === undefined || row[key] === where[key]);
  const researchCampaign = {
    findMany: async ({ where }: Row) => mocks.campaigns.filter((row) => row.idempotencyKey.startsWith(where.idempotencyKey.startsWith)).map((row) => ({ ...row })),
    findUnique: async ({ where }: Row) => { const row = mocks.campaigns.find((item) => item.id === where.id); return row ? { ...row } : null; },
    create: async ({ data }: Row) => {
      const row = { id: `c${mocks.campaigns.length + 1}`, status: 'QUEUED', workflowRunId: null, dispatchLeaseUntil: null, dispatchAttemptedAt: null,
        checkpointVersion: 0, completedAreas: 0, candidateCount: 0, error: null, updatedAt: new Date(), ...data };
      mocks.campaigns.push(row);
      return { ...row };
    },
    updateMany: async ({ where, data }: Row) => {
      const rows = mocks.campaigns.filter((row) => matches(row, where));
      rows.forEach((row) => apply(row, data));
      return { count: rows.length };
    },
    update: async ({ where, data }: Row) => { const row = mocks.campaigns.find((item) => item.id === where.id)!; apply(row, data); return row; }
  };
  const prisma: Row = {
    researchCampaign, agentAutomationSettings: { findUnique: async () => mocks.settings },
    organization: { findUnique: async () => null }, prospectCandidate: { findMany: async () => [] }
  };
  prisma.$transaction = async (work: (tx: unknown) => unknown) => work(prisma);
  return { prisma };
});
vi.mock('../../lib/overture-query', () => ({ searchOvertureArea: async () => ({ businesses: [], hitLimit: false }) }));
vi.mock('../../lib/site-contacts', () => ({ addSiteContacts: async (businesses: unknown[]) => businesses }));
vi.mock('../../lib/osm', () => ({ createOsmSearchService: () => ({ resolveSearchBounds: mocks.bounds }) }));
vi.mock('../../lib/research/search-service', () => ({
  resolveProspectSearchPlan: mocks.plan, splitProspectSearchArea: () => [], enrichProspectBatch: async (businesses: unknown[]) => businesses
}));
vi.mock('../../lib/fsq-places', async (original) => ({
  ...await original<typeof import('../../lib/fsq-places')>(), isFsqEnabled: () => mocks.fsqEnabled.current, searchFsqByNiche: mocks.fsq
}));
vi.mock('../../lib/research/niche-expansion', () => ({ expandNicheTerms: async () => [] }));
vi.mock('../../lib/research/apify-google-places', () => ({
  isApifyGooglePlacesEnabled: () => mocks.apifyEnabled.current, startApifyGooglePlacesSearch: mocks.apifyStart, getApifyGooglePlacesSearch: mocks.apifyGet
}));
vi.mock('../../lib/research/candidates', async (original) => ({
  ...await original<typeof import('../../lib/research/candidates')>(),
  countVisibleCampaignCandidates: async (_db: unknown, id: string) => mocks.saved.filter((item) => item.campaignId === id).length,
  filterAvailableCampaignBusinesses: async (_db: unknown, _id: string, businesses: ExternalBusiness[]) => businesses.filter(({ osmId }) => !mocks.saved.some((item) => item.osmId === osmId)),
  persistCampaignCandidates: async (_tx: unknown, campaignId: string, businesses: ExternalBusiness[]) => { mocks.saved.push(...businesses.map((item) => ({ ...item, campaignId }))); }
}));
// The whole day: whatever the hourly job starts runs until it stops.
vi.mock('../../lib/research/runtime', () => ({
  startProspectingCampaign: async (id: string) => {
    mocks.started.push(id);
    if (mocks.run.current) await (await import('../../workflows/prospecting')).prospectingCampaign(id);
    return { runId: `run-${mocks.started.length}` };
  },
  cancelProspectingRun: async (runId: string) => { mocks.cancelled.push(runId); }
}));

import { runAutonomousProspecting } from '../../lib/agents/autonomous-prospecting-cron';
import { resumeIncompleteDailyCampaign } from '../../lib/agents/resume-incomplete-daily-campaign';
import { routineTargets } from '../../lib/research/daily-plan';

const places = (prefix: string, count: number): ExternalBusiness[] => Array.from({ length: count }, (_, index) => ({
  osmId: `fsq/${prefix}${index}`, name: `Barbearia ${prefix}${index}`, phone: '(11) 98888-0000', website: null, instagram: null, whatsapp: null,
  address: 'Rua A, 1, São Paulo, SP', category: 'Barbearia', latitude: -23.5, longitude: -46.6, source: 'Foursquare'
}));
const cronAt = (time: string) => {
  vi.setSystemTime(new Date(`2026-12-29T${time}:00-03:00`));
  return runAutonomousProspecting(new Request('http://localhost/cron', { headers: { authorization: 'Bearer test-secret' } }), Number(time.slice(0, 2)));
};
const campaign = () => mocks.campaigns[0];

beforeEach(() => {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-29T09:00:00-03:00'));
  vi.spyOn(console, 'error').mockImplementation(() => {});
  process.env.CRON_SECRET = 'test-secret';
  mocks.campaigns.length = mocks.saved.length = mocks.cancelled.length = mocks.started.length = 0;
  mocks.settings = { paused: false, prospectingEnabled: true, prospectingDailyLimit: 10, prospectingTime: '09:00', prospectingNiches: ['barbearia'] };
  mocks.apifyEnabled.current = mocks.fsqEnabled.current = mocks.run.current = true;
  mocks.fsq.mockReset().mockResolvedValue([]);
  mocks.bounds.mockReset().mockResolvedValue({ south: -24, north: -23, west: -47, east: -46 });
  mocks.plan.mockReset().mockResolvedValue({ areas: [], release: 'r', areaPlanTruncated: false });
  mocks.paid.mockReset().mockResolvedValue(true);
  mocks.apifyStart.mockReset().mockResolvedValue({ runId: 'google-1' });
  mocks.apifyGet.mockReset().mockResolvedValue({ status: 'SUCCEEDED', businesses: [] });
});
afterEach(() => { vi.useRealTimers(); });

describe('the daily limit of paid searches', () => {
  test('the routine draws from its own allowance', async () => {
    await cronAt('09:00');
    expect(mocks.paid).toHaveBeenCalledWith('routine');
    expect(mocks.apifyStart).toHaveBeenCalledTimes(1);
  });

  test('once used up, the list ends with a notice and Google is not asked', async () => {
    mocks.paid.mockResolvedValue(false);
    await cronAt('09:00');
    expect(mocks.apifyStart).not.toHaveBeenCalled();
    expect(campaign()).toMatchObject({ status: 'COMPLETED' });
    expect(campaign().error).toMatch(/limite diário de buscas pagas/i);
  });
});

describe('a short list is taken up again the next hour', () => {
  beforeEach(() => { mocks.plan.mockResolvedValue({ areas: [{ depth: 6 }], release: 'r', areaPlanTruncated: false }); });

  test('and completes once the source is back, without paying for Google again', async () => {
    mocks.fsq.mockRejectedValue(new Error('503'));
    await cronAt('09:00');
    expect(campaign()).toMatchObject({ status: 'COMPLETED', checkpoint: { shortfall: 'SOURCE_DOWN' } });
    expect(campaign().error).toMatch(/Foursquare não respondeu.*Nova tentativa na próxima hora/);

    mocks.fsq.mockReset().mockResolvedValue(places('a', 30));
    await cronAt('10:00');
    expect(mocks.saved).toHaveLength(10);
    expect(campaign()).toMatchObject({ status: 'COMPLETED', error: null });
    expect(mocks.apifyStart).toHaveBeenCalledTimes(1);
  });

  test('also when the hourly job arrives late', async () => {
    mocks.fsq.mockRejectedValue(new Error('503'));
    await cronAt('09:00');
    mocks.fsq.mockReset().mockResolvedValue(places('a', 30));
    vi.setSystemTime(new Date('2026-12-29T11:05:00-03:00'));
    await runAutonomousProspecting(new Request('http://localhost/cron', { headers: { authorization: 'Bearer test-secret' } }), 10);
    expect(mocks.saved).toHaveLength(10);
  });

  test('but only for a limited number of rounds', async () => {
    mocks.fsq.mockRejectedValue(new Error('503'));
    for (const hour of ['09', '10', '11', '12', '13', '14', '15', '16', '17', '18']) await cronAt(`${hour}:00`);
    expect(mocks.started).toHaveLength(7);
    expect(campaign().error).toMatch(/As tentativas de hoje terminaram/);
    expect(mocks.apifyStart).toHaveBeenCalledTimes(1);
  });

  test('and not twice within the same half hour', async () => {
    mocks.fsq.mockRejectedValue(new Error('503'));
    await cronAt('09:00');
    await cronAt('10:00');
    expect(await resumeIncompleteDailyCampaign()).toMatchObject({ resumed: false });
    expect(mocks.started).toHaveLength(2);
  });

  test('until every city was searched, and then it says the companies ran out', async () => {
    mocks.fsq.mockResolvedValue([]);
    for (const hour of ['09', '10', '11', '12', '13', '14', '15']) await cronAt(`${hour}:00`);
    expect(campaign()).toMatchObject({ status: 'COMPLETED', checkpoint: { shortfall: 'EXHAUSTED' } });
    expect(campaign().error).toMatch(/não há mais empresas novas/);
    expect(campaign().error).not.toMatch(/não respondeu|próxima hora/);
    // 27 cities, 8 per round.
    expect(mocks.started).toHaveLength(4);
    expect(mocks.apifyStart).toHaveBeenCalledTimes(1);
  });

  test('a result of Google that could not be read is read again, not bought again', async () => {
    mocks.fsqEnabled.current = false;
    mocks.apifyGet.mockRejectedValue(new Error('timeout'));
    await cronAt('09:00');
    expect(campaign()).toMatchObject({ status: 'COMPLETED', checkpoint: { shortfall: 'SOURCE_DOWN' } });
    expect(campaign().error).toMatch(/Google Maps não respondeu/);
    mocks.apifyGet.mockReset().mockResolvedValue({ status: 'SUCCEEDED', businesses: places('g', 12).map((item) => ({ ...item, osmId: `apify/${item.osmId}`, source: 'Google Maps (Apify)' })) });
    await cronAt('10:30');
    expect(mocks.saved).toHaveLength(10);
    expect(mocks.apifyStart).toHaveBeenCalledTimes(1);
  });
});

describe('a research that stopped moving', () => {
  const stopped = async () => { mocks.run.current = false; await cronAt('09:00'); };

  test('is left alone before 30 minutes', async () => {
    await stopped();
    vi.setSystemTime(new Date('2026-12-29T09:29:00-03:00'));
    await resumeIncompleteDailyCampaign();
    expect(mocks.started).toHaveLength(1);
  });

  test('is started again after 30 minutes and keeps what it had done', async () => {
    await stopped();
    campaign().checkpoint = { areas: [], fsqCities: ['santos, sp'], apifyAttempted: true, apifyAttemptedAt: new Date().toISOString(), apifyRunId: 'google-1' };
    await cronAt('10:00');
    expect(mocks.cancelled).toEqual(['run-1']);
    expect(campaign()).toMatchObject({ status: 'RUNNING', workflowRunId: 'run-2', checkpoint: { apifyRunId: 'google-1', fsqCities: ['santos, sp'], stallRestarts: 1 } });
  });

  test('is given up after three new starts', async () => {
    await stopped();
    for (const hour of ['10', '11', '12', '13', '14', '15', '16']) await cronAt(`${hour}:00`);
    expect(mocks.started).toHaveLength(4);
    expect(campaign().status).toBe('FAILED');
    expect(campaign().error).toMatch(/parou de avançar/);
  });
});

describe('a helper service being down does not cancel the research', () => {
  test('the area plan fails and Foursquare still fills the list', async () => {
    mocks.plan.mockRejectedValue(new Error('Catálogo Overture indisponível (503).'));
    mocks.fsq.mockResolvedValue(places('a', 30));
    await cronAt('09:00');
    expect(mocks.saved).toHaveLength(10);
  });

  test('without Google, what Foursquare found stays when the open base is down', async () => {
    mocks.apifyEnabled.current = false;
    mocks.plan.mockRejectedValue(new Error('Catálogo Overture indisponível (503).'));
    mocks.fsq.mockResolvedValueOnce(places('a', 4)).mockResolvedValue([]);
    await cronAt('09:00');
    expect(mocks.saved).toHaveLength(4);
    expect(campaign()).toMatchObject({ status: 'COMPLETED', checkpoint: { shortfall: 'SOURCE_DOWN' } });
  });

  test('the service that locates cities is named apart from Foursquare', async () => {
    mocks.bounds.mockRejectedValue(new Error('unavailable'));
    await cronAt('09:00');
    expect(mocks.fsq).not.toHaveBeenCalled();
    expect(mocks.apifyStart).toHaveBeenCalledTimes(1);
    expect(campaign().error).toMatch(/serviço que localiza as cidades não respondeu/);
    expect(campaign().error).not.toMatch(/Foursquare/);
  });

  test('a city the map does not know is skipped instead of stopping the research', async () => {
    mocks.bounds.mockRejectedValueOnce(Object.assign(new Error('not found'), { name: 'OsmPlaceNotFoundError' }));
    mocks.fsq.mockResolvedValue(places('a', 30));
    await cronAt('09:00');
    expect(mocks.saved).toHaveLength(10);
  });

  test('one niche that cannot be prepared does not stop the others', async () => {
    mocks.apifyEnabled.current = mocks.fsqEnabled.current = false;
    mocks.settings!.prospectingNiches = ['3x barbearia', '3x academia'];
    mocks.plan.mockRejectedValueOnce(new Error('down')).mockResolvedValue({ areas: [{ depth: 6 }], release: 'r', areaPlanTruncated: false });
    await cronAt('09:00');
    expect(mocks.campaigns.map(({ niche, status }) => [niche, status])).toEqual([['barbearia', 'FAILED'], ['academia', 'COMPLETED']]);
    expect(mocks.started).toEqual(['c2']);
    // The other one starts the next hour, in its own city.
    mocks.run.current = false;
    await cronAt('10:00');
    expect(mocks.started).toEqual(['c2', 'c1']);
    expect(campaign().checkpoint.areas).toEqual([{ depth: 6 }]);
  });
});

test('with the routine off, only the searches asked for in the chat are resumed', async () => {
  mocks.fsq.mockRejectedValue(new Error('503'));
  await cronAt('09:00');
  mocks.settings!.prospectingEnabled = false;
  vi.setSystemTime(new Date('2026-12-29T10:00:00-03:00'));
  expect(await resumeIncompleteDailyCampaign()).toMatchObject({ resumed: false });
  campaign().idempotencyKey = 'autonomous:2026-12-29:plan-1-0';
  expect(await resumeIncompleteDailyCampaign()).toMatchObject({ resumed: true });
});

describe('a city that fails is skipped, not the whole source', () => {
  const down = (city: string) => mocks.bounds.mockImplementation(async (_region: string, name: string) => ({ south: -24, north: -23, west: -47, east: -46, name, city }));
  const failing = (...names: string[]) => {
    down('');
    mocks.fsq.mockImplementation(async ({ bounds }: { bounds: { name: string } }) => {
      asked.push(bounds.name);
      if (names.includes(bounds.name)) throw new Error('503');
      return places(bounds.name, 2);
    });
  };
  const asked: string[] = [];
  const city = () => routineTargets('2026-12-29', ['barbearia'], 10)[0].city;
  beforeEach(() => { asked.length = 0; });

  test('after three attempts the next city goes on, and Google is not needed', async () => {
    failing(city());
    await cronAt('09:00');
    expect(asked.filter((name) => name === city())).toHaveLength(3);
    expect(mocks.saved).toHaveLength(10);
    expect(mocks.apifyStart).not.toHaveBeenCalled();
    expect(campaign().checkpoint.fsqUnavailable).toBeUndefined();
  });

  test('three different cities failing in a row make the source unavailable, and only then Google is asked', async () => {
    down('');
    mocks.fsq.mockImplementation(async ({ bounds }: { bounds: { name: string } }) => {
      expect(mocks.apifyStart).not.toHaveBeenCalled();
      asked.push(bounds.name);
      throw new Error('401');
    });
    await cronAt('09:00');
    expect(asked).toHaveLength(9);
    expect(new Set(asked).size).toBe(3);
    expect(campaign().checkpoint.fsqUnavailable).toBe(true);
    expect(mocks.apifyStart).toHaveBeenCalledTimes(1);
  });

  test('in the next round the city that failed comes after the others', async () => {
    mocks.plan.mockResolvedValue({ areas: [{ depth: 6 }], release: 'r', areaPlanTruncated: false });
    mocks.apifyEnabled.current = false;
    down('');
    mocks.fsq.mockImplementation(async ({ bounds }: { bounds: { name: string } }) => { asked.push(bounds.name); if (bounds.name === city()) throw new Error('503'); return []; });
    await cronAt('09:00');
    asked.length = 0;
    await cronAt('10:00');
    expect(asked[0]).not.toBe(city());
    for (const hour of ['11', '12', '13', '14', '15']) await cronAt(`${hour}:00`);
    expect(asked).toContain(city());
    // Only after the 19 cities the first round had not reached.
    expect(asked.indexOf(city())).toBe(19);
  });
});

describe('a routine with several niches is never left in part', () => {
  beforeEach(() => { mocks.settings!.prospectingNiches = ['3x barbearia', '3x academia']; mocks.run.current = false; });

  test('every niche is saved before any city is located', async () => {
    const saved: number[] = [];
    mocks.plan.mockImplementation(async () => { saved.push(mocks.campaigns.length); return { areas: [{ depth: 6 }], release: 'r', areaPlanTruncated: false }; });
    await cronAt('09:00');
    expect(saved).toEqual([2, 2]);
    expect(mocks.started).toEqual(['c1', 'c2']);
    expect(mocks.campaigns.map((row) => row.checkpoint)).toEqual([{ areas: [{ depth: 6 }] }, { areas: [{ depth: 6 }] }]);
  });

  test('the next hour creates the niches still missing without repeating the others', async () => {
    await cronAt('09:00');
    mocks.campaigns.pop();
    await cronAt('10:00');
    await cronAt('11:00');
    expect(mocks.campaigns.map((row) => row.niche)).toEqual(['barbearia', 'academia']);
  });

  test('a niche added after the day started waits for the next day', async () => {
    await cronAt('09:00');
    mocks.settings!.prospectingNiches = ['3x barbearia', '3x academia', '3x pet shop'];
    await cronAt('10:00');
    expect(mocks.campaigns).toHaveLength(2);
  });
});

describe('a chat request is taken up again before the routine hour', () => {
  test.each([['on', true], ['off', false]])('with the routine %s', async (_name, enabled) => {
    mocks.fsq.mockRejectedValue(new Error('503'));
    mocks.plan.mockResolvedValue({ areas: [{ depth: 6 }], release: 'r', areaPlanTruncated: false });
    await cronAt('09:00');
    campaign().idempotencyKey = 'autonomous:2026-12-29:plan-1-0';
    mocks.settings!.prospectingTime = '18:00';
    mocks.settings!.prospectingEnabled = enabled;
    mocks.fsq.mockReset().mockResolvedValue(places('a', 30));
    await cronAt('10:00');
    expect(mocks.saved).toHaveLength(10);
    expect(mocks.campaigns).toHaveLength(1);
  });
});

test('a research left running from the day before is closed, keeping what it found', async () => {
  mocks.run.current = false;
  vi.setSystemTime(new Date('2026-12-28T23:00:00-03:00'));
  await runAutonomousProspecting(new Request('http://localhost/cron', { headers: { authorization: 'Bearer test-secret' } }));
  mocks.saved.push({ ...places('a', 1)[0], campaignId: campaign().id });
  mocks.settings!.paused = true;
  await cronAt('09:00');
  expect(campaign()).toMatchObject({ status: 'FAILED', candidateCount: 1 });
  expect(campaign().error).toMatch(/dia terminou/);
  expect(mocks.cancelled).toEqual(['run-1']);
});
