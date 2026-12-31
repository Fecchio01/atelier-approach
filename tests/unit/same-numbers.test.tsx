import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterAll, beforeAll, describe, expect, test, vi } from 'vitest';

// The three screens are rendered for real against the local database; only the
// session and the components that draw the numbers are replaced, to read them.
const seen = vi.hoisted(() => ({ painel: [] as any[], metas: [] as any[], relatorios: [] as any[] }));
vi.mock('@/lib/auth', () => ({ getCurrentUser: vi.fn(async () => ({ id: 'ana', name: 'Ana' })) }));
vi.mock('../../lib/auth', () => ({ getCurrentUser: vi.fn(async () => ({ id: 'ana', name: 'Ana' })) }));
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn(), refresh: vi.fn(), replace: vi.fn() }),
  usePathname: () => '/', useSearchParams: () => new URLSearchParams()
}));
// The page-load lifecycle stamps rows with the real clock, not the frozen test one.
vi.mock('@/lib/crm-lifecycle-page-request', () => ({ processCrmLifecycleForPageRequest: vi.fn(async () => undefined) }));
vi.mock('@/components/charts/goal-charts', () => ({ GoalCharts: (props: any) => { seen.painel.push(props); return null; } }));
vi.mock('../../app/(app)/metas/goal-center', () => ({ GoalCenter: (props: any) => { seen.metas.push(props); return null; } }));
vi.mock('@/components/team-goal-progress', () => ({ TeamGoalProgress: (props: any) => { seen.relatorios.push(props); return null; } }));
vi.mock('../../app/(app)/metas/result-importer', () => ({ ResultImporter: () => null }));
vi.mock('@/components/dashboard-actions', () => ({ DashboardActions: () => null }));
vi.mock('@/components/daily-close-control', () => ({ DailyCloseControl: () => null }));
vi.mock('@/components/report-period-navigation', () => ({ ReportPeriodNavigation: () => null }));
vi.mock('@/components/dashboard-shared-sync', () => ({ DashboardSharedSync: () => null }));

import { getDashboardTrend } from '../../lib/dashboard-trend';
import { prisma } from '../../lib/db';
import { getGoalPeriodWindow } from '../../lib/goal-periods';
import { getTeamGoalActualsByPeriod, type GoalMetricKey } from '../../lib/metrics';
import { buildDailyReportSnapshot, buildReport } from '../../lib/reports';

// Wednesday, 6 March 2041, 12:00 in Brasília.
const now = new Date('2041-03-06T15:00:00Z');
const week = getGoalPeriodWindow('WEEKLY', now, 1);
const keys: GoalMetricKey[] = ['approaches', 'interests', 'meetings', 'proposalsSent', 'sales', 'revenue', 'mrr', 'followUpsCompleted', 'conversionRate'];
const actualsOf = (progress: any) => Object.fromEntries(keys.map((key) => [key, progress[key].actual]));
const prefix = 'same-numbers-';
const at = (iso: string) => new Date(iso);

async function lead(name: string, data: {
  activities?: any[]; stageHistory?: any[]; saleEvents?: any[]; followUps?: any[]; stage?: any;
}) {
  await prisma.lead.create({ data: {
    osmId: `${prefix}${name}`, name, stage: data.stage ?? 'CONTACTED',
    activities: { create: data.activities ?? [] }, stageHistory: { create: data.stageHistory ?? [] },
    saleEvents: { create: data.saleEvents ?? [] }, followUps: { create: data.followUps ?? [] }
  } });
}

const contact = (iso: string, channel = 'WHATSAPP') => ({ actorId: 'ana', type: 'CONTACT', channel, note: 'Conversa.', createdAt: at(iso) });
const stageNote = (iso: string) => ({ actorId: 'ana', type: 'STAGE_CHANGE', note: 'Etapa alterada para CONTACTED.', createdAt: at(iso) });
const move = (fromStage: string, toStage: string, iso: string) => ({ actorId: 'ana', fromStage, toStage, createdAt: at(iso) });

async function cleanUp() {
  await prisma.lead.deleteMany({ where: { osmId: { startsWith: prefix } } });
  await prisma.goal.deleteMany({ where: { periodStart: week.start } });
}

describe('Painel, Metas and Relatórios for the same period', () => {
  beforeAll(async () => {
    vi.stubGlobal('React', React);
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(now);
    await cleanUp();
    await prisma.goal.create({ data: {
      ownerId: '__team__', periodKind: 'WEEKLY', periodStart: week.start, periodEnd: week.end,
      approachesTarget: 10, proposalsSentTarget: 4
    } });
    // Moved to Abordado: the move itself left history and two activities behind.
    await lead('moved', {
      activities: [stageNote('2041-03-04T13:00:00Z'), contact('2041-03-04T13:00:00Z', 'OTHER')],
      stageHistory: [move('NEW', 'CONTACTED', '2041-03-04T13:00:00Z')]
    });
    // Approached once, then contacted again and taken to a proposal and a sale.
    await lead('progressed', {
      stage: 'WON',
      activities: [contact('2041-03-04T14:00:00Z'), contact('2041-03-05T14:00:00Z', 'PHONE')],
      stageHistory: [
        move('NEW', 'CONTACTED', '2041-03-04T14:00:00Z'), move('CONTACTED', 'QUALIFIED', '2041-03-04T15:00:00Z'),
        move('QUALIFIED', 'MEETING', '2041-03-04T16:00:00Z'), move('MEETING', 'PROPOSAL', '2041-03-05T13:00:00Z')
      ],
      saleEvents: [{ actorId: 'ana', saleValue: 900, mrr: 90, occurredAt: at('2041-03-05T18:00:00Z') }]
    });
    // Approached the week before; this week only came back from a follow-up.
    await lead('returned', {
      activities: [contact('2041-02-26T13:00:00Z'), stageNote('2041-03-05T13:00:00Z'), contact('2041-03-05T13:00:00Z', 'OTHER')],
      stageHistory: [
        move('NEW', 'CONTACTED', '2041-02-26T13:00:00Z'), move('CONTACTED', 'FOLLOW_UP', '2041-02-28T13:00:00Z'),
        move('FOLLOW_UP', 'CONTACTED', '2041-03-05T13:00:00Z')
      ],
      followUps: [{ ownerId: 'ana', state: 'COMPLETED', note: 'Retorno.', dueDate: at('2041-03-05T12:00:00Z'), completedAt: at('2041-03-05T13:00:00Z') }]
    });
    // Registered outside the funnel.
    await lead('outside', { stage: 'WON', activities: [contact('2041-03-06T13:00:00Z', 'IN_PERSON')] });
    // Data older than StageHistory: the meeting only left the system note.
    await lead('old-records', { activities: [{ actorId: 'ana', type: 'STAGE_CHANGE', note: 'Etapa alterada para MEETING.', createdAt: at('2041-03-05T15:00:00Z') }] });
    // Sunday 23:30 in Brasília: still the previous week.
    await lead('sunday-night', { stageHistory: [move('NEW', 'CONTACTED', '2041-03-04T02:30:00Z')] });
  });

  afterAll(async () => {
    await cleanUp();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  test('show the same totals', async () => {
    const [{ default: Home }, { default: Goals }, { default: Reports }] = await Promise.all([
      import('../../app/(app)/painel/page'), import('../../app/(app)/metas/page'), import('../../app/(app)/relatorios/page')
    ]);
    renderToStaticMarkup(await Home({ searchParams: Promise.resolve({ period: 'week' }) }));
    renderToStaticMarkup(await Goals());
    const reportsHtml = renderToStaticMarkup(await Reports({ searchParams: Promise.resolve({ period: 'week' }) }));

    const expected = { approaches: 3, interests: 1, meetings: 2, proposalsSent: 1, sales: 1, revenue: 900, mrr: 90, followUpsCompleted: 1, conversionRate: 33.33 };
    // The Painel draws the weekly chart first, then the monthly one.
    expect(actualsOf(seen.painel[0].progress)).toEqual(expected);
    expect(Object.fromEntries(keys.map((key) => [key, seen.metas[0].weeklyActuals[key]]))).toEqual(expected);
    expect(actualsOf(seen.relatorios[0].progress)).toEqual(expected);
    expect(seen.painel[0].progress.proposalsSent.target).toBe(4);
    expect(reportsHtml).toContain('33,3%');
  }, 60_000);

  test('match the daily close, the summaries and the history Darwin plans from', async () => {
    const report = await buildReport({ from: week.start, to: week.end });
    const [planned] = await getTeamGoalActualsByPeriod([week], now);
    const monday = await buildDailyReportSnapshot({ from: at('2041-03-04T03:00:00Z'), to: at('2041-03-05T03:00:00Z'), closedAt: at('2041-03-05T03:00:00Z') });

    expect([report.conversion.approaches, planned.approaches, monday.summary.approaches]).toEqual([3, 3, 2]);
    expect(report.members).toEqual([expect.objectContaining({ memberId: 'ana', approaches: 3 })]);
    expect(report.channels.map(({ channel, approaches }) => [channel, approaches]).filter(([, count]) => count)).toEqual(
      expect.arrayContaining([['WHATSAPP', 1], ['OTHER', 1], ['IN_PERSON', 1]])
    );
  });
});

describe('a saved cycle longer than 32 days', () => {
  const start = new Date('2042-01-01T03:00:00Z');
  const end = new Date('2042-03-16T03:00:00Z');

  beforeAll(async () => {
    vi.stubGlobal('React', React);
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2042-03-10T15:00:00Z'));
    await prisma.goal.create({ data: { ownerId: '__team__', periodKind: 'MONTHLY', periodStart: start, periodEnd: end, approachesTarget: 10 } });
    await lead('long-cycle', { stageHistory: [move('NEW', 'CONTACTED', '2042-01-05T13:00:00Z')] });
  });

  afterAll(async () => {
    await prisma.lead.deleteMany({ where: { osmId: `${prefix}long-cycle` } });
    await prisma.goal.deleteMany({ where: { periodStart: start } });
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  test('keeps what happened at its beginning', async () => {
    seen.painel.length = 0;
    seen.metas.length = 0;
    const [{ default: Home }, { default: Goals }] = await Promise.all([
      import('../../app/(app)/painel/page'), import('../../app/(app)/metas/page')
    ]);
    renderToStaticMarkup(await Home({ searchParams: Promise.resolve({ period: 'month' }) }));
    renderToStaticMarkup(await Goals());

    expect(seen.painel[1].progress.approaches.actual).toBe(1);
    expect(seen.metas[0].monthlyActuals.approaches).toBe(1);
    const trend = getDashboardTrend(
      [{ id: 'l', stage: 'CONTACTED', saleValue: null, mrr: null, followUps: [], activities: [],
        approaches: [{ actorId: 'ana', createdAt: new Date('2042-03-09T13:00:00Z'), channel: null }] }],
      { start, end }, 'month'
    );
    expect(trend.reduce((total, point) => total + point.approaches, 0)).toBe(1);
  }, 60_000);
});
