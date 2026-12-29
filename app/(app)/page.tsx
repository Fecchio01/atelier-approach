import { redirect } from 'next/navigation';
import Link from 'next/link';
import type { ReactNode } from 'react';
import {
  ArrowSquareOutIcon,
  CalendarCheckIcon,
  ChartBarIcon,
  CurrencyDollarIcon,
  FunnelIcon,
  MagnifyingGlassIcon,
  PaperPlaneTiltIcon,
  LightningIcon,
  TrophyIcon,
  UserIcon,
  UsersThreeIcon
} from '@phosphor-icons/react/dist/ssr';

import { GoalCharts } from '@/components/charts/goal-charts';
import { FunnelChart } from '@/components/charts/funnel-chart';
import { FollowUpChart } from '@/components/charts/follow-up-chart';
import { countByDay, getPeriodProgress } from '@/lib/dashboard-charts';
import { DashboardPeriodProvider, DashboardPeriodView, type Period } from '@/components/dashboard-period';
import { DashboardPeriodSelector } from '@/components/dashboard-period-selector';
import { DailyCloseControl } from '@/components/daily-close-control';
import { DashboardTrendChart } from '@/components/dashboard-trend-chart';
import { DashboardFollowUps } from '@/components/dashboard-follow-ups';
import { DashboardMotionArticle, DashboardMotionSection } from '@/components/dashboard-motion-card';
import { DashboardLifecycleWarnings } from '@/components/dashboard-lifecycle-warnings';
import { DashboardPendingActions } from '@/components/dashboard-pending-actions';
import { DashboardSharedSync } from '@/components/dashboard-shared-sync';
import { getCurrentOrganization } from '@/lib/organizations';
import { getCurrentUser } from '@/lib/auth';
import { prisma } from '@/lib/db';
import { canManage } from '@/lib/roles';
import { getDailyReportForDate } from '@/lib/daily-reports';
import { getMemberProfiles } from '@/lib/member-profile';
import { getDashboardTrend } from '@/lib/dashboard-trend';
import { loadApproaches } from '@/lib/approach-loader';
import { getDashboardMetrics, getTeamGoalProgress, getTeamGoalTargets, type MetricLead } from '@/lib/metrics';
import { getDashboardLifecycleWarnings } from '@/lib/dashboard-lifecycle-warnings';
import { getDashboardPendingActions } from '@/lib/dashboard-pending-actions';
import { processCrmLifecycleForPageRequest } from '@/lib/crm-lifecycle-page-request';
import { getCrmBoardVersion } from '@/lib/crm-board-version';
import { addImportedMetricTotals, getImportedMetricTotalsForExactRange } from '@/lib/metric-imports';
import { getDashboardDataFetchWindow, getGoalPeriodWindow, getLocalDayWindow, selectDashboardWindow, type GoalPeriodWindow } from '@/lib/goal-periods';
import { auxiliaryFunnelStages, mainFunnelStages, normalizeFunnelStage, stageLabels } from '@/lib/funnel';

const teamOwnerId = '__team__';
const money = (value: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 }).format(value);
function localDateParam(value: Date) {
  const parts = new Intl.DateTimeFormat('en', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(value);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((item) => item.type === type)?.value ?? '';
  return `${part('year')}-${part('month')}-${part('day')}`;
}

function windowLabel(window: GoalPeriodWindow) {
  const date = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric' });
  return `${date.format(window.start)} a ${date.format(new Date(window.end.getTime() - 1))}`;
}

function Result({ label, value }: { label: string; value: string | number }) {
  return <div className="min-w-0">
    <strong className="block truncate text-xl font-semibold tabular-nums tracking-tight text-white md:text-2xl">{value}</strong>
    <span className="mt-1 block text-xs leading-snug text-white/50">{label}</span>
  </div>;
}

export default async function Home({ searchParams }: { searchParams: Promise<{ period?: string }> }) {
  const user = await getCurrentUser();
  if (!user) redirect('/login');
  const params = await searchParams;
  // The original company keeps its name even if this lookup fails.
  const companyName = (await getCurrentOrganization().catch(() => null))?.name ?? 'Arvello';
  const period: Period = params.period === 'day' || params.period === 'month' ? params.period : 'week';
  const now = new Date();
  const today = getLocalDayWindow(now);
  const pendingActionsCutoff = new Date(now.getTime() - 3 * 24 * 60 * 60 * 1000);
  const meetingReminderCutoff = new Date(now.getTime() + 24 * 60 * 60 * 1000);
  await processCrmLifecycleForPageRequest(undefined, now);
  // Saved cycles define what has to be read, however long they are.
  const [settings, goals] = await Promise.all([
    prisma.teamGoalSettings.findUnique({ where: { id: 'team' } }),
    prisma.goal.findMany({
    where: {
      ownerId: teamOwnerId,
      OR: [
        { periodKind: 'WEEKLY', periodStart: { lte: now }, periodEnd: { gt: now } },
        { periodKind: 'MONTHLY', periodStart: { lte: now }, periodEnd: { gt: now } }
      ]
    },
    select: {
      periodKind: true, periodStart: true, periodEnd: true,
      approachesTarget: true, interestsTarget: true, meetingsTarget: true, proposalsSentTarget: true,
      salesTarget: true, revenueTarget: true, mrrTarget: true,
      followUpsCompletedTarget: true, conversionRateTarget: true
    },
    orderBy: { periodStart: 'desc' }
    })
  ]);
  const monthlyStartDay = settings?.monthlyStartDay ?? 1;
  const weeklyGoal = goals.find((goal) => goal.periodKind === 'WEEKLY' && goal.periodStart <= now && goal.periodEnd > now);
  const weeklyPeriod: GoalPeriodWindow = weeklyGoal
    ? { kind: 'WEEKLY', start: weeklyGoal.periodStart, end: weeklyGoal.periodEnd }
    : getGoalPeriodWindow('WEEKLY', now, monthlyStartDay);
  const monthlyGoal = goals.find((goal) => goal.periodKind === 'MONTHLY' && goal.periodStart <= now && goal.periodEnd > now);
  const monthlyPeriod: GoalPeriodWindow = monthlyGoal
    ? { kind: 'MONTHLY', start: monthlyGoal.periodStart, end: monthlyGoal.periodEnd }
    : getGoalPeriodWindow('MONTHLY', now, monthlyStartDay);
  const fetchWindow = getDashboardDataFetchWindow(now, [weeklyPeriod, monthlyPeriod]);
  const [profiles, dailyReport, leads, activities, stageHistory, saleEvents, followUps, upcomingFollowUps, lifecycleWarnings, actionLeads, boardVersion, nextFollowUpDates, recentFollowUpDates] = await Promise.all([
    getMemberProfiles(),
    getDailyReportForDate(now),
    prisma.lead.findMany({ select: {
      id: true, stage: true, saleValue: true, mrr: true, wonAt: true, wonById: true,
      _count: { select: { saleEvents: true } }
    } }),
    prisma.activity.findMany({ where: { createdAt: { gte: fetchWindow.from, lt: fetchWindow.to } }, select: { leadId: true, actorId: true, type: true, createdAt: true, note: true }, orderBy: { createdAt: 'asc' } }),
    prisma.stageHistory.findMany({ where: { createdAt: { gte: fetchWindow.from, lt: fetchWindow.to } }, select: { leadId: true, actorId: true, fromStage: true, toStage: true, createdAt: true } }),
    prisma.saleEvent.findMany({ where: { occurredAt: { gte: fetchWindow.from, lt: fetchWindow.to }, reversedAt: null }, select: { leadId: true, actorId: true, saleValue: true, mrr: true, occurredAt: true } }),
    prisma.followUp.findMany({
      where: { OR: [
        { state: 'PENDING', dueDate: { lt: today.end } },
        { state: 'COMPLETED', completedAt: { gte: fetchWindow.from, lt: fetchWindow.to } }
      ] },
      select: { id: true, leadId: true, dueDate: true, completedAt: true, ownerId: true, state: true, lead: { select: { id: true, name: true } } }
    }),
    prisma.followUp.findMany({
      where: { state: 'PENDING', dueDate: { gte: today.end } },
      orderBy: [{ dueDate: 'asc' }, { id: 'asc' }],
      take: 5,
      select: { id: true, leadId: true, dueDate: true, completedAt: true, ownerId: true, state: true, lead: { select: { id: true, name: true } } }
    }),
    getDashboardLifecycleWarnings(now),
    prisma.lead.findMany({
      where: {
        postFollowUpAt: null,
        OR: [
          { stage: { in: ['IN_CONVERSATION', 'QUALIFIED'] }, stageEnteredAt: { lte: pendingActionsCutoff } },
          { stage: 'MEETING', OR: [{ meetingAt: null }, { meetingAt: { lte: meetingReminderCutoff } }] }
        ]
      },
      orderBy: [{ stageEnteredAt: 'asc' }, { id: 'asc' }],
      select: { id: true, name: true, stage: true, stageEnteredAt: true, meetingAt: true, postFollowUpAt: true }
    }),
    getCrmBoardVersion(),
    prisma.followUp.findMany({
      where: { state: 'PENDING', dueDate: { gte: today.end, lt: new Date(today.end.getTime() + 8 * 24 * 60 * 60 * 1000) } },
      select: { dueDate: true }
    }),
    prisma.followUp.findMany({
      where: { state: 'COMPLETED', completedAt: { gte: new Date(today.start.getTime() - 6 * 24 * 60 * 60 * 1000), lt: today.end } },
      select: { completedAt: true }
    })
  ]);

  const rangeOf = (value: Period) => ({ ...selectDashboardWindow(value, now, weeklyPeriod, monthlyPeriod), now });
  const dayRange = rangeOf('day');
  const [dayImports, weeklyImports, monthlyImports] = await Promise.all([
    getImportedMetricTotalsForExactRange(dayRange.start, dayRange.end),
    getImportedMetricTotalsForExactRange(weeklyPeriod.start, weeklyPeriod.end),
    getImportedMetricTotalsForExactRange(monthlyPeriod.start, monthlyPeriod.end)
  ]);
  const dataFrom = [dayRange.start, weeklyPeriod.start, monthlyPeriod.start].reduce((earliest, date) => date < earliest ? date : earliest);
  const dataTo = [dayRange.end, weeklyPeriod.end, monthlyPeriod.end].reduce((latest, date) => date > latest ? date : latest);
  const activitiesInPeriods = activities.filter(({ createdAt }) => createdAt >= dataFrom && createdAt < dataTo);
  const stageHistoryInPeriods = stageHistory.filter(({ createdAt }) => createdAt >= dataFrom && createdAt < dataTo);
  const saleEventsInPeriods = saleEvents.filter(({ occurredAt }) => occurredAt >= dataFrom && occurredAt < dataTo);
  const completedFollowUpsInPeriods = followUps.filter((followUp) => followUp.state !== 'COMPLETED' || Boolean(followUp.completedAt && followUp.completedAt >= dataFrom && followUp.completedAt < dataTo));

  const approaches = await loadApproaches({ from: dataFrom, to: dataTo });
  const byLead = <T extends { leadId: string }>(rows: T[]) => {
    const result = new Map<string, T[]>();
    for (const row of rows) result.set(row.leadId, [...(result.get(row.leadId) ?? []), row]);
    return result;
  };
  const activitiesByLead = byLead(activitiesInPeriods);
  const historyByLead = byLead(stageHistoryInPeriods);
  const salesByLead = byLead(saleEventsInPeriods);
  const approachesByLead = byLead(approaches);
  const followUpsByLead = byLead([...completedFollowUpsInPeriods, ...upcomingFollowUps]);
  const metricLeads: MetricLead[] = leads.map((lead) => ({
    ...lead,
    hasSaleHistory: lead._count?.saleEvents > 0,
    approaches: approachesByLead.get(lead.id) ?? [],
    activities: (activitiesByLead.get(lead.id) ?? []).map(({ actorId, type, createdAt, note }) => ({ actorId, type, createdAt, note })),
    stageHistory: historyByLead.get(lead.id) ?? [],
    saleEvents: salesByLead.get(lead.id) ?? [],
    followUps: (followUpsByLead.get(lead.id) ?? []).map(({ id, dueDate, completedAt, ownerId, state, lead: followUpLead }) => ({ id, dueDate, completedAt, ownerId, state, lead: followUpLead }))
  }));

  const withImportedTotals = (metrics: ReturnType<typeof getDashboardMetrics>, imported: Awaited<ReturnType<typeof getImportedMetricTotalsForExactRange>>) => {
    const goalActuals = addImportedMetricTotals(metrics.goalActuals, imported);
    return { ...metrics, approaches: goalActuals.approaches, interests: goalActuals.interests, meetings: goalActuals.meetings, won: goalActuals.sales, sales: goalActuals.revenue, mrr: goalActuals.mrr, goalActuals };
  };
  const weeklyMetrics = withImportedTotals(getDashboardMetrics(metricLeads, { start: weeklyPeriod.start, end: weeklyPeriod.end, now }), weeklyImports);
  const monthlyMetrics = withImportedTotals(getDashboardMetrics(metricLeads, { start: monthlyPeriod.start, end: monthlyPeriod.end, now }), monthlyImports);
  const weeklyProgress = getTeamGoalProgress(weeklyMetrics.goalActuals, getTeamGoalTargets(weeklyGoal));
  const monthlyProgress = getTeamGoalProgress(monthlyMetrics.goalActuals, getTeamGoalTargets(monthlyGoal));
  const names = new Map(profiles.map((profile) => [profile.id, profile.name]));
  names.set(user.id, user.name || user.id);
  const nameFor = (id: string) => names.get(id) ?? id;
  const dashboardActions = getDashboardPendingActions(actionLeads, now);
  const funnelItem = (stage: (typeof mainFunnelStages)[number] | (typeof auxiliaryFunnelStages)[number]) => ({
    label: stageLabels[stage],
    leads: metricLeads.filter((lead) => normalizeFunnelStage(lead.stage) === stage).length
  });
  const upcomingByDay = countByDay(nextFollowUpDates.map(({ dueDate }) => dueDate), now, 1, 7);
  const completedByDay = countByDay(recentFollowUpDates.flatMap(({ completedAt }) => completedAt ? [completedAt] : []), now, -6, 7);
  const weeklyProgressTime = getPeriodProgress(weeklyPeriod.start, weeklyPeriod.end, now);
  const monthlyProgressTime = getPeriodProgress(monthlyPeriod.start, monthlyPeriod.end, now);
  const dailyDate = localDateParam(now);

  // All three periods are computed now, so switching between them is instant.
  const viewOf = (value: Period, imports: typeof dayImports) => {
    const range = rangeOf(value);
    const metrics = withImportedTotals(getDashboardMetrics(metricLeads, range), imports);
    return {
      metrics,
      imports,
      periodLabel: value === 'day' ? 'Hoje' : value === 'week' ? 'Esta semana' : 'Este ciclo mensal',
      trend: getDashboardTrend(metricLeads, range, value),
      mine: (user ? metrics.personalResults[user.id] : undefined) ?? { approaches: 0, interests: 0, meetings: 0, sales: 0, won: 0 },
      teamRows: Object.entries(metrics.personalResults).sort(([first], [second]) => nameFor(first).localeCompare(nameFor(second))),
      cards: [
        { label: 'MRR', value: money(metrics.mrr), detail: 'Receita recorrente', Icon: ChartBarIcon },
        { label: 'Abordagens', value: String(metrics.approaches), detail: 'Contatos iniciados', Icon: PaperPlaneTiltIcon },
        { label: 'Interesses', value: String(metrics.interests), detail: 'Leads qualificados', Icon: UsersThreeIcon },
        { label: 'Reuniões', value: String(metrics.meetings), detail: 'Reuniões registradas', Icon: CalendarCheckIcon }
      ]
    };
  };
  const views = { day: viewOf('day', dayImports), week: viewOf('week', weeklyImports), month: viewOf('month', monthlyImports) };
  const byPeriod = (render: (view: ReturnType<typeof viewOf>) => ReactNode) =>
    <DashboardPeriodView day={render(views.day)} week={render(views.week)} month={render(views.month)} />;

  return <DashboardPeriodProvider initial={period}><section className="mx-auto max-w-[1480px] px-5 py-8 md:px-8 md:py-10 xl:px-10">
    <DashboardSharedSync version={boardVersion} />
    <header className="flex flex-col gap-6 lg:flex-row lg:items-end lg:justify-between">
      <div>
        <p className="text-[10px] font-semibold uppercase tracking-[0.2em] text-white/40">{companyName}</p>
        <h1 className="mt-2 text-3xl font-semibold tracking-[-0.045em] text-white md:text-[2.1rem]">Visão operacional</h1>
        {byPeriod((view) => <p className="mt-2 max-w-[60ch] text-sm text-white/55">Indicadores do funil para {view.periodLabel.toLowerCase()}{view.imports.batchCount > 0 ? ` · inclui ${view.imports.batchCount} lote${view.imports.batchCount === 1 ? '' : 's'} importado${view.imports.batchCount === 1 ? '' : 's'} (sem atribuição individual)` : ''}.</p>)}
      </div>
      <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
        <DashboardPeriodSelector />
        <Link href="/pesquisa" className="inline-flex min-h-10 items-center justify-center gap-2 rounded-lg bg-[var(--atelier-green)] px-4 text-sm font-semibold text-[#101411] transition-transform duration-[var(--atelier-motion-duration)] ease-[var(--atelier-motion-easing)] hover:-translate-y-px active:translate-y-px">
          <MagnifyingGlassIcon size={17} weight="bold" aria-hidden="true" />Pesquisar empresas
        </Link>
      </div>
    </header>

    <div className="mt-5">
      <DailyCloseControl initiallyClosed={Boolean(dailyReport)} reportHref={`/relatorios?period=day&date=${dailyDate}`} canReopen={canManage(user)} />
    </div>

    <div className="mt-5">
      <DashboardLifecycleWarnings warnings={lifecycleWarnings} />
    </div>

    {byPeriod((view) => <div className="mt-7 grid grid-cols-2 gap-3 md:grid-cols-3 xl:grid-cols-5">
      <DashboardMotionArticle className="col-span-2 flex min-h-[118px] items-center gap-4 rounded-xl border border-[var(--atelier-green)]/20 bg-[var(--atelier-surface)] p-4 md:col-span-1 md:min-h-[132px] md:flex-col md:items-start md:justify-between md:p-5">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-[var(--atelier-green)]/[0.09] text-[var(--atelier-green)]"><CurrencyDollarIcon size={21} weight="regular" aria-hidden="true" /></span>
        <div className="min-w-0">
          <p className="text-xs font-medium text-white/55">Receita vendida</p>
          <p className="mt-1 truncate text-2xl font-semibold tabular-nums tracking-tight text-white md:text-[1.65rem]">{money(view.metrics.sales)}</p>
          <p className="mt-1 truncate text-xs text-[var(--atelier-green)]">{view.metrics.won} negócio{view.metrics.won === 1 ? '' : 's'} ganho{view.metrics.won === 1 ? '' : 's'}</p>
        </div>
      </DashboardMotionArticle>
      {view.cards.map(({ label, value, detail, Icon }) => <DashboardMotionArticle className="flex min-h-[118px] min-w-0 flex-col justify-between rounded-xl border border-white/[0.08] bg-[var(--atelier-surface)] p-4 transition-colors duration-[var(--atelier-motion-duration)] ease-[var(--atelier-motion-easing)] hover:border-white/[0.14] md:min-h-[132px] md:p-5" key={label}>
        <div className="flex items-center gap-2.5 text-[var(--atelier-green)]"><Icon size={18} weight="regular" aria-hidden="true" /><p className="truncate text-xs font-medium text-white/65">{label}</p></div>
        <div className="min-w-0">
          <p className="truncate text-xl font-semibold tabular-nums tracking-tight text-white md:text-2xl">{value}</p>
          <p className="mt-1 truncate text-[11px] leading-snug text-white/40">{detail}</p>
        </div>
      </DashboardMotionArticle>)}
    </div>)}

    <div className="mt-4">
      {byPeriod((view) => <DashboardTrendChart data={view.trend} periodLabel={view.periodLabel} />)}
    </div>

    <div className="mt-6 grid items-stretch gap-4 xl:grid-cols-2">
      <DashboardMotionSection className="rounded-xl border border-white/[0.08] bg-[var(--atelier-surface)] p-4 md:p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-[var(--atelier-green)]/[0.08] text-[var(--atelier-green)]"><LightningIcon size={19} weight="regular" aria-hidden="true" /></span>
            <div><h2 className="text-base font-semibold tracking-tight">Meta semanal da equipe</h2><p className="mt-1 text-xs text-white/50">{windowLabel(weeklyPeriod)}</p></div>
          </div>
          <Link href="/metas" className="inline-flex shrink-0 items-center gap-1.5 text-xs font-medium text-[var(--atelier-green)] hover:text-white">Editar metas <ArrowSquareOutIcon size={14} aria-hidden="true" /></Link>
        </div>
        <div className="mt-4"><GoalCharts progress={weeklyProgress} hasApproaches={weeklyMetrics.approaches > 0} {...weeklyProgressTime} /></div>
        {weeklyImports.batchCount > 0 && <p className="mt-3 text-[10px] text-white/45">Inclui {weeklyImports.batchCount} lote{weeklyImports.batchCount === 1 ? '' : 's'} de resultados importados · equipe</p>}
      </DashboardMotionSection>
      <DashboardMotionSection className="rounded-xl border border-white/[0.08] bg-[var(--atelier-surface)] p-4 md:p-5">
        <div className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-[var(--atelier-green)]/[0.08] text-[var(--atelier-green)]"><TrophyIcon size={19} weight="regular" aria-hidden="true" /></span>
            <div><h2 className="text-base font-semibold tracking-tight">Meta do ciclo mensal</h2><p className="mt-1 text-xs text-white/50">{windowLabel(monthlyPeriod)} · começa no dia {monthlyStartDay}</p></div>
          </div>
          <Link href="/metas" className="inline-flex shrink-0 items-center gap-1.5 text-xs font-medium text-[var(--atelier-green)] hover:text-white">Editar metas <ArrowSquareOutIcon size={14} aria-hidden="true" /></Link>
        </div>
        <div className="mt-4"><GoalCharts progress={monthlyProgress} hasApproaches={monthlyMetrics.approaches > 0} {...monthlyProgressTime} /></div>
        {monthlyImports.batchCount > 0 && <p className="mt-3 text-[10px] text-white/45">Inclui {monthlyImports.batchCount} lote{monthlyImports.batchCount === 1 ? '' : 's'} de resultados importados · equipe</p>}
      </DashboardMotionSection>
    </div>

    <div className="mt-6 grid items-stretch gap-4 xl:grid-cols-2">
      {dashboardActions.length > 0 && <DashboardMotionSection className="min-w-0 xl:col-span-2">
        <DashboardPendingActions actions={dashboardActions} />
      </DashboardMotionSection>}

      <DashboardMotionSection className="flex min-w-0 flex-col rounded-xl border border-white/[0.08] bg-[var(--atelier-surface)] p-4 md:p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="flex items-start gap-3">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-[var(--atelier-green)]/[0.08] text-[var(--atelier-green)]"><CalendarCheckIcon size={19} weight="regular" aria-hidden="true" /></span>
            <div><h2 className="text-base font-semibold tracking-tight">Follow-ups</h2><p className="mt-1 text-xs text-white/50">Feitos nos últimos 7 dias e agendados para os próximos.</p></div>
          </div>
          <p className="rounded-lg border border-white/[0.07] px-3 py-2 text-xs text-white/50">Concluídos no período <strong className="ml-1 tabular-nums text-white">{byPeriod((view) => view.metrics.goalActuals.followUpsCompleted)}</strong></p>
        </div>
        {byPeriod((view) => <>
        <FollowUpChart overdue={view.metrics.overdue.length} today={view.metrics.dueToday.length} completed={completedByDay} upcoming={upcomingByDay} />
        {view.metrics.overdue.length + view.metrics.dueToday.length + view.metrics.upcoming.length > 0 && <details className="mt-3 border-t border-white/[0.07] pt-3">
        <summary className="cursor-pointer text-xs font-medium text-[var(--atelier-green)] outline-none hover:text-white focus-visible:ring-2 focus-visible:ring-[var(--atelier-green)]">Ver as empresas</summary>
        <div className="mt-4 grid flex-1 gap-4 sm:grid-cols-3 sm:divide-x sm:divide-white/[0.08]">
          <section className="flex min-w-0 flex-col sm:pr-4" aria-labelledby="overdue-followups-heading">
            <h3 id="overdue-followups-heading" className="flex items-center gap-2 text-xs font-semibold text-white/70"><span className="size-1.5 rounded-full bg-rose-300" />Em atraso <span className="tabular-nums text-white/40">{view.metrics.overdue.length}</span></h3>
            <DashboardFollowUps followUps={view.metrics.overdue} empty="Nenhum follow-up vencido." nameFor={nameFor} overdue />
          </section>
          <section className="flex min-w-0 flex-col sm:px-4" aria-labelledby="today-followups-heading">
            <h3 id="today-followups-heading" className="flex items-center gap-2 text-xs font-semibold text-white/70"><span className="size-1.5 rounded-full bg-[var(--atelier-green)]" />Para hoje <span className="tabular-nums text-white/40">{view.metrics.dueToday.length}</span></h3>
            <DashboardFollowUps followUps={view.metrics.dueToday} empty="Nenhum retorno para hoje." nameFor={nameFor} />
          </section>
          <section className="flex min-w-0 flex-col sm:pl-4" aria-labelledby="upcoming-followups-heading">
            <h3 id="upcoming-followups-heading" className="flex items-center gap-2 text-xs font-semibold text-white/70"><span className="size-1.5 rounded-full bg-sky-300" />Próximos <span className="tabular-nums text-white/40">{view.metrics.upcoming.length}</span></h3>
            <DashboardFollowUps followUps={view.metrics.upcoming} empty="Nenhum retorno futuro pendente." nameFor={nameFor} upcoming />
          </section>
        </div>
        </details>}
        </>)}
      </DashboardMotionSection>

      <DashboardMotionSection className="flex min-w-0 flex-col rounded-xl border border-white/[0.08] bg-[var(--atelier-surface)] p-4 md:p-5">
        <div className="flex items-start gap-3">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-[var(--atelier-green)]/[0.08] text-[var(--atelier-green)]"><FunnelIcon size={19} weight="regular" aria-hidden="true" /></span>
          <div><h2 className="text-base font-semibold tracking-tight">Funil atual</h2><p className="mt-1 text-xs text-white/50">Empresas em cada etapa do funil.</p></div>
        </div>
        <FunnelChart main={mainFunnelStages.map(funnelItem)} auxiliary={auxiliaryFunnelStages.map(funnelItem)} />
      </DashboardMotionSection>
    </div>

    <div className="mt-6 grid items-stretch gap-4 xl:grid-cols-[minmax(0,1.55fr)_minmax(280px,0.85fr)]">
      <DashboardMotionSection className="flex min-w-0 flex-col rounded-xl border border-white/[0.08] bg-[var(--atelier-surface)] p-4 md:p-5">
        <div className="flex items-start gap-3">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-[var(--atelier-green)]/[0.08] text-[var(--atelier-green)]"><UsersThreeIcon size={19} weight="regular" aria-hidden="true" /></span>
          <div><h2 className="text-base font-semibold tracking-tight">Desempenho da equipe</h2><p className="mt-1 text-xs text-white/50">Resultados registrados · {byPeriod((view) => view.periodLabel.toLowerCase())}</p></div>
        </div>
        <div className="atelier-scrollbar-accent mt-4 min-w-0 flex-1 overflow-x-auto">
          <table className="w-full min-w-[650px] border-collapse text-left text-xs">
            <thead><tr className="border-b border-white/10 text-[10px] font-semibold uppercase tracking-[0.12em] text-white/40"><th className="pb-3 pr-4">Membro</th><th className="px-2 pb-3 text-right">Abordagens</th><th className="px-2 pb-3 text-right">Interesses</th><th className="px-2 pb-3 text-right">Reuniões</th><th className="px-2 pb-3 text-right">Vendas</th><th className="pb-3 pl-2 text-right">Vendido</th></tr></thead>
            <tbody>
              {byPeriod((view) => view.teamRows.length ? view.teamRows.map(([ownerId, result]) => <tr className="border-b border-white/[0.06] last:border-0" key={ownerId}>
                <th scope="row" className="py-3 pr-4 font-medium text-white"><span className="flex items-center gap-2.5"><span className="flex size-7 shrink-0 items-center justify-center rounded-lg bg-white/[0.06] text-[10px] font-semibold text-white/70">{nameFor(ownerId).trim().split(/\s+/).slice(0, 2).map((part) => part[0]?.toUpperCase()).join('')}</span><span className="max-w-40 truncate">{nameFor(ownerId)}</span></span></th>
                <td className="px-2 py-3 text-right tabular-nums text-white/70">{result.approaches}</td><td className="px-2 py-3 text-right tabular-nums text-white/70">{result.interests}</td><td className="px-2 py-3 text-right tabular-nums text-white/70">{result.meetings}</td><td className="px-2 py-3 text-right tabular-nums text-white/70">{result.won}</td><td className="py-3 pl-2 text-right tabular-nums text-white/70">{money(result.sales)}</td>
              </tr>) : <tr><td colSpan={6} className="py-5 text-white/50">Ainda não há atividades neste período.</td></tr>)}
            </tbody>
          </table>
        </div>
      </DashboardMotionSection>

      <DashboardMotionSection className="flex min-w-0 flex-col rounded-xl border border-white/[0.08] bg-[var(--atelier-surface)] p-4 md:p-5">
        <div className="flex items-start gap-3">
          <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-[var(--atelier-green)]/[0.08] text-[var(--atelier-green)]"><UserIcon size={19} weight="regular" aria-hidden="true" /></span>
          <div><h2 className="text-base font-semibold tracking-tight">Meu desempenho</h2><p className="mt-1 text-xs text-white/50">{user.name ?? 'Membro'} · {byPeriod((view) => view.periodLabel.toLowerCase())}</p></div>
        </div>
        {byPeriod((view) => <div className="mt-5 grid grid-cols-2 gap-x-3 gap-y-5 text-left">
          <Result label="Abordagens" value={view.mine.approaches} />
          <Result label="Interesses" value={view.mine.interests} />
          <Result label="Reuniões" value={view.mine.meetings} />
          <Result label="Vendas" value={view.mine.won} />
          <Result label="Receita vendida" value={money(view.mine.sales)} />
        </div>)}
      </DashboardMotionSection>
    </div>

    <footer className="mt-8 flex flex-col gap-1 border-t border-white/[0.07] pt-4 text-xs text-white/40 sm:flex-row sm:items-center sm:justify-between">
      <span><span className="font-medium text-white/65">{companyName}</span> · Prospecção e funil</span>
    </footer>
  </section></DashboardPeriodProvider>;
}
