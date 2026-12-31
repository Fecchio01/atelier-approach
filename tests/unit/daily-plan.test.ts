import { beforeEach, describe, expect, it, vi } from 'vitest';

type Row = Record<string, any>;
const db = vi.hoisted(() => ({ campaigns: [] as Array<Record<string, any>>, settings: null as Record<string, any> | null, started: [] as string[], crm: { followUpDelayDays: 2 } as Record<string, any> }));

vi.mock('@/lib/db', () => {
  const matches = (row: Row, key: any) => typeof key === 'string' ? row.idempotencyKey === key : row.idempotencyKey.startsWith(key.startsWith);
  return { prisma: {
    crmSettings: {
      findUnique: async () => db.crm,
      upsert: async ({ update }: Row) => (db.crm = { ...db.crm, ...update })
    },
    agentAutomationSettings: {
      findUnique: async () => db.settings,
      upsert: async ({ update }: Row) => (db.settings = { ...db.settings, ...update })
    },
    researchCampaign: {
      findMany: async ({ where }: Row) => db.campaigns.filter((row) => where.id ? where.id.in.includes(row.id) : matches(row, where.idempotencyKey)),
      findUnique: async ({ where }: Row) => db.campaigns.find((row) => row.id === where.id || row.idempotencyKey === where.idempotencyKey) ?? null,
      aggregate: async ({ where }: Row) => ({ _sum: { maxCandidates: db.campaigns.filter((row) => matches(row, where.idempotencyKey)).reduce((total, row) => total + row.maxCandidates, 0) } }),
      create: async ({ data }: Row) => {
        const row = { id: `c${db.campaigns.length + 1}`, status: 'QUEUED', workflowRunId: null, checkpointVersion: 0, updatedAt: new Date(), ...data };
        db.campaigns.push(row);
        return row;
      },
      updateMany: async ({ where, data }: Row) => {
        const row = db.campaigns.find((item) => item.id === where.id);
        if (row) Object.assign(row, data);
        return { count: row ? 1 : 0 };
      },
      deleteMany: async ({ where }: Row) => {
        const index = db.campaigns.findIndex((item) => item.id === where.id);
        if (index >= 0) db.campaigns.splice(index, 1);
        return { count: index >= 0 ? 1 : 0 };
      },
      update: async ({ where, data }: Row) => Object.assign(db.campaigns.find((item) => item.id === where.id)!, data)
    }
  } };
});
vi.mock('@/lib/research/search-service', () => ({ resolveProspectSearchPlan: async () => ({ areas: [{}], release: 'r' }) }));
vi.mock('@/lib/research/runtime', () => ({ startProspectingCampaign: async (id: string) => { db.started.push(id); return { runId: `run-${id}` }; } }));

import { applyDarwinActions } from '@/lib/agents/darwin-commands';
import { runAutonomousProspecting } from '@/lib/agents/autonomous-prospecting-cron';
import { isRoutineKey, routineTargets } from '@/lib/research/daily-plan';

const cron = () => runAutonomousProspecting(new Request('http://localhost/cron', { headers: { authorization: 'Bearer test-secret' } }));
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
const tomorrow = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date(Date.now() + 86_400_000));

beforeEach(() => {
  process.env.CRON_SECRET = 'test-secret';
  db.campaigns.length = 0;
  db.started.length = 0;
  db.crm = { followUpDelayDays: 2 };
  db.settings = { paused: false, prospectingEnabled: true, prospectingDailyLimit: 10, prospectingTime: '07:00', prospectingNiches: [] };
});

describe('daily research plan', () => {
  it('reads quantities from saved niches and keeps the rotation otherwise', () => {
    expect(routineTargets('2026-12-24', ['3x barbearia', '4x academia'], 10).map(({ niche, count }) => [niche, count]))
      .toEqual([['barbearia', 3], ['academia', 4]]);
    expect(routineTargets('2026-12-24', ['barbearia', 'academia'], 10)).toHaveLength(1);
    expect(isRoutineKey('autonomous:2026-12-24:2')).toBe(true);
    expect(isRoutineKey('autonomous:2026-12-24:plan-1-0')).toBe(false);
  });

  it('creates and starts one campaign per niche, only once', async () => {
    await applyDarwinActions([{ type: 'SET_ROUTINE_NICHES', items: [{ niche: 'barbearia', count: 3 }, { niche: 'academia', count: 4 }] }]);
    expect(db.settings!.prospectingNiches).toEqual(['3x barbearia', '4x academia']);
    await cron();
    await cron();
    expect(db.campaigns.map((row) => [row.niche, row.maxCandidates])).toEqual([['barbearia', 3], ['academia', 4]]);
    expect(db.started).toEqual(['c1', 'c2']);
  });

  it('starts a request for today at once and still runs the routine', async () => {
    await applyDarwinActions([{ type: 'PLAN_RESEARCH', date: today, items: [{ niche: 'pet shop', count: 2 }] }]);
    expect(db.started).toEqual(['c1']);
    await cron();
    expect(db.campaigns).toHaveLength(2);
  });

  it('keeps a request for tomorrow queued', async () => {
    const reply = await applyDarwinActions([{ type: 'PLAN_RESEARCH', date: tomorrow, items: [{ niche: 'barbearia', count: 3 }] }]);
    expect(reply).toContain('Programei');
    expect(db.started).toEqual([]);
    expect(db.campaigns[0]).toMatchObject({ status: 'QUEUED', criteria: { replacesRoutine: true } });
  });

  it('runs a request on its day with the daily research turned off', async () => {
    db.settings!.prospectingEnabled = false;
    await applyDarwinActions([{ type: 'PLAN_RESEARCH', date: tomorrow, items: [{ niche: 'barbearia', count: 3 }] }]);
    expect(db.started).toEqual([]);
    vi.useFakeTimers({ now: Date.parse(`${tomorrow}T12:00:00-03:00`) });
    try {
      await cron();
    } finally {
      vi.useRealTimers();
    }
    expect(db.started).toEqual(['c1']);
    // The routine stays off: only the requested search exists.
    expect(db.campaigns).toHaveLength(1);
  });

  it.each([['today', today], ['tomorrow', tomorrow]])('warns, before confirming, that a request for %s will not run while paused', async (_when, date) => {
    db.settings!.paused = true;
    const reply = await applyDarwinActions([{ type: 'PLAN_RESEARCH', date, items: [{ niche: 'barbearia', count: 3 }] }]);
    expect(reply).toMatch(/^A automação está pausada: esta pesquisa não vai rodar/);
    expect(reply).not.toMatch(/Pronto|Comecei|Programei|Os resultados aparecem/);
    expect(db.started).toEqual([]);
  });

  it('refuses dates in the past and changes several settings at once', async () => {
    expect(await applyDarwinActions([{ type: 'PLAN_RESEARCH', date: '2020-01-01', items: [{ niche: 'academia' }] }])).toContain('Só consigo');
    await applyDarwinActions([{ type: 'SET_PAUSED', enabled: true }, { type: 'SET_DAILY_LIMIT', limit: 15 }, { type: 'SET_DAILY_CLOSE', hour: 20 }]);
    expect(db.settings).toMatchObject({ paused: true, prospectingDailyLimit: 15, dailyCloseTime: '20:00' });
  });

  it('undoes the last change and cancels planned searches', async () => {
    db.settings!.prospectingNiches = ['15x loja de roupas'];
    await applyDarwinActions([{ type: 'SET_ROUTINE_NICHES', items: [{ niche: 'academia', count: 4 }] }]);
    await applyDarwinActions([{ type: 'UNDO' }]);
    expect(db.settings!.prospectingNiches).toEqual(['15x loja de roupas']);

    await applyDarwinActions([{ type: 'PLAN_RESEARCH', date: tomorrow, items: [{ niche: 'barbearia', count: 3 }] }]);
    expect(await applyDarwinActions([{ type: 'CANCEL_PLANNED' }])).toContain('Cancelei 1');
    expect(db.campaigns).toEqual([]);

    await applyDarwinActions([{ type: 'PLAN_RESEARCH', date: tomorrow, items: [{ niche: 'pet shop', count: 2 }] }]);
    await applyDarwinActions([{ type: 'UNDO' }]);
    expect(db.campaigns).toEqual([]);
    expect(db.settings!.prospectingNiches).toEqual(['15x loja de roupas']);
  });

  it('applies chosen cities and contact requirements to new searches', async () => {
    await applyDarwinActions([{ type: 'SET_CITIES', cities: [{ city: 'Campinas', state: 'sp' }] }, { type: 'SET_REQUIREMENTS', require: ['whatsapp'] }, { type: 'SET_FOLLOW_UP_DAYS', days: 5 }]);
    await cron();
    expect(db.campaigns[0]).toMatchObject({ city: 'Campinas', region: 'Campinas, SP', criteria: { require: ['whatsapp'], lockCity: true } });
    expect(db.crm.followUpDelayDays).toBe(5);
    expect(await applyDarwinActions([{ type: 'SHOW_SETTINGS' }])).toContain('Campinas/SP');
  });

  it('marks only a request naming a city as tied to it', async () => {
    await applyDarwinActions([{ type: 'SET_CITIES', cities: [{ city: 'Campinas', state: 'SP' }, { city: 'Santos', state: 'SP' }] }]);
    await applyDarwinActions([{ type: 'PLAN_RESEARCH', date: tomorrow, items: [{ niche: 'barbearia', count: 3, city: 'Recife', state: 'PE' }, { niche: 'academia', count: 2 }] }]);
    expect(db.campaigns.map((row) => row.criteria.pinnedCity)).toEqual([true, false]);
  });

  it('keeps the other chosen cities for the routine to move on to', async () => {
    await applyDarwinActions([{ type: 'SET_CITIES', cities: [{ city: 'Campinas', state: 'SP' }, { city: 'Santos', state: 'SP' }] }]);
    await cron();
    const row = db.campaigns[0];
    expect(row.criteria.pinnedCity).toBe(false);
    expect(row.criteria.otherCities).toEqual([{ city: row.city === 'Santos' ? 'Campinas' : 'Santos', state: 'SP' }]);
  });
});
