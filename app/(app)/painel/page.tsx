import { redirect } from 'next/navigation';
import Link from 'next/link';
import type { ReactNode } from 'react';
import { MagnifyingGlassIcon } from '@phosphor-icons/react/dist/ssr';

import { GoalCharts } from '@/components/charts/goal-charts';
import { FunnelChart } from '@/components/charts/funnel-chart';
import { FollowUpChart } from '@/components/charts/follow-up-chart';
import { countByDay, getPeriodProgress } from '@/lib/dashboard-charts';
import { DashboardPeriodProvider, DashboardPeriodView, type Period } from '@/components/dashboard-period';
import { DashboardPeriodSelector } from '@/components/dashboard-period-selector';
import { DashboardActions } from '@/components/dashboard-actions';
import { DashboardTrendChart } from '@/components/dashboard-trend-chart';
import { DashboardFollowUps } from '@/components/dashboard-follow-ups';
import { DashboardLifecycleWarnings } from '@/components/dashboard-lifecycle-warnings';
import { DashboardPendingActions } from '@/components/dashboard-pending-actions';
import { DashboardSharedSync } from '@/components/dashboard-shared-sync';
import { buttonClass, Card, EmptyState } from '@/components/ui';
import { formatMoney } from '@/lib/goal-format';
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
function localDateParam(value: Date) {
  const parts = new Intl.DateTimeFormat('en', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(value);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((item) => item.type === type)?.value ?? '';
  return `${part('year')}-${part('month')}-${part('day')}`;
}

function windowLabel(window: GoalPeriodWindow) {
  const date = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric' });
  return `${date.format(window.start)} a ${date.format(new Date(window.end.getTime() - 1))}`;
}

/** A number with its name. Long amounts wrap instead of being cut. */
function Result({ label, value, detail, large = false, className = '' }: { label: string; value: string | number; detail?: string; large?: boolean; className?: string }) {
  return <div className={`min-w-0 ${className}`}>
    <dt className="text-caption font-semibold text-ink-3">{label}</dt>
    <dd>
      <span className={`block font-semibold tabular-nums text-ink [overflow-wrap:anywhere] ${large ? 'text-title @2xl:text-largetitle' : 'text-title'}`}>{value}</span>
      {detail ? <span className="block text-caption text-ink-3">{detail}</span> : null}
    </dd>
  </div>;
}

const memberColumns = ['Abordagens', 'Interesses', 'Reuniões', 'Vendas', 'Vendido'];

function Panel({ title, description, action, children, className = '' }: { title: string; description?: ReactNode; action?: ReactNode; children: ReactNode; className?: string }) {
  return <Card className={`flex min-w-0 flex-col p-4 md:p-5 ${className}`}>
    <div className="flex flex-wrap items-start justify-between gap-x-3">
      <div className="min-w-0">
        <h2 className="text-headline font-semibold text-ink">{title}</h2>
        {description ? <p className="mt-0.5 text-caption text-ink-3">{description}</p> : null}
      </div>
      {action}
    </div>
    {children}
  </Card>;
}

export default async function DashboardPage({ searchParams }: { searchParams: Promise<{ period?: string }> }) {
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
      teamRows: Object.entries(metrics.personalResults).sort(([first], [second]) => nameFor(first).localeCompare(nameFor(second)))
    };
  };
  const views = { day: viewOf('day', dayImports), week: viewOf('week', weeklyImports), month: viewOf('month', monthlyImports) };
  const byPeriod = (render: (view: ReturnType<typeof viewOf>) => ReactNode) =>
    <DashboardPeriodView day={render(views.day)} week={render(views.week)} month={render(views.month)} />;

  const manages = canManage(user);
  // A company that has not recorded anything gets directions instead of empty charts.
  const isNew = leads.length === 0 && [dayImports, weeklyImports, monthlyImports].every((imports) => imports.batchCount === 0);
  const imported = (count: number) => `Inclui ${count} lote${count === 1 ? '' : 's'} de resultados importados · equipe`;
  const hasTargets = (progress: typeof weeklyProgress) => Object.values(progress).some((item) => item.target !== null);
  const goalPanels = [
    { title: 'Meta semanal da equipe', description: windowLabel(weeklyPeriod), progress: weeklyProgress, metrics: weeklyMetrics, time: weeklyProgressTime, imports: weeklyImports },
    { title: 'Meta do ciclo mensal', description: `${windowLabel(monthlyPeriod)} · começa no dia ${monthlyStartDay}`, progress: monthlyProgress, metrics: monthlyMetrics, time: monthlyProgressTime, imports: monthlyImports }
  ].filter((panel) => !isNew || hasTargets(panel.progress));

  return <DashboardPeriodProvider initial={period}><section className="mx-auto max-w-6xl space-y-section p-page pt-6 md:pt-10">
    <DashboardSharedSync version={boardVersion} />
    <header className="space-y-4">
      <div>
        <p className="text-caption font-semibold text-[color:var(--ui-eyebrow)] [overflow-wrap:anywhere]">{companyName}</p>
        <h1 className="mt-1 text-largetitle font-bold text-ink">Painel</h1>
        {!isNew && byPeriod((view) => <p className="mt-1 text-body text-ink-3">Indicadores do funil para {view.periodLabel.toLowerCase()}{view.imports.batchCount > 0 ? ` · inclui ${view.imports.batchCount} lote${view.imports.batchCount === 1 ? '' : 's'} importado${view.imports.batchCount === 1 ? '' : 's'} (sem atribuição individual)` : ''}.</p>)}
      </div>
      <div className="flex flex-wrap items-center gap-2">
        {!isNew && <DashboardPeriodSelector />}
        <Link href="/pesquisa" className={buttonClass('primary', 'flex-1 sm:ml-auto sm:flex-none')}>
          <MagnifyingGlassIcon size={17} weight="bold" aria-hidden="true" />Pesquisar empresas
        </Link>
        <DashboardActions initiallyClosed={Boolean(dailyReport)} reportHref={`/relatorios?period=day&date=${dailyDate}`} manages={manages} />
      </div>
    </header>

    {isNew && <Card>
      <EmptyState title="Comece pela primeira empresa" description="Pesquise empresas e guarde no funil as que interessam. Depois do primeiro contato, os números da equipe aparecem aqui."
        action={<span className="flex flex-wrap justify-center gap-2">
          <Link href="/crm" className={buttonClass('secondary')}>Abrir o funil</Link>
          {manages && <Link href="/metas" className={buttonClass('quiet')}>Definir metas</Link>}
        </span>} />
    </Card>}

    <DashboardLifecycleWarnings warnings={lifecycleWarnings} />
    {dashboardActions.length > 0 && <DashboardPendingActions actions={dashboardActions} />}

    {!isNew && <Card className="@container p-4 md:p-5">
      {byPeriod((view) => <dl className="grid grid-cols-6 gap-x-4 gap-y-4">
        <Result large className="col-span-6 @md:col-span-3" label="Receita vendida" value={formatMoney(view.metrics.sales)} detail={`${view.metrics.won} negócio${view.metrics.won === 1 ? '' : 's'} ganho${view.metrics.won === 1 ? '' : 's'}`} />
        <Result large className="col-span-6 @md:col-span-3" label="Mensalidade (MRR)" value={formatMoney(view.metrics.mrr)} detail="Receita recorrente" />
        <Result className="col-span-2 border-t border-line pt-3" label="Abordagens" value={view.metrics.approaches} detail="Empresas abordadas pela primeira vez" />
        <Result className="col-span-2 border-t border-line pt-3" label="Interesses" value={view.metrics.interests} detail="Chegaram a Qualificado" />
        <Result className="col-span-2 border-t border-line pt-3" label="Reuniões" value={view.metrics.meetings} detail="Avanços para reunião" />
      </dl>)}
    </Card>}

    {goalPanels.length > 0 && <div className="grid gap-4 xl:grid-cols-2">
      {goalPanels.map((panel) => <Panel key={panel.title} title={panel.title} description={panel.description}
        action={<Link href="/metas" className={buttonClass('quiet', '-mr-2 -mt-1')}>Editar metas</Link>}>
        <div className="mt-4"><GoalCharts compact progress={panel.progress} hasApproaches={panel.metrics.approaches > 0} {...panel.time} /></div>
        {panel.imports.batchCount > 0 && <p className="mt-3 text-caption text-ink-3">{imported(panel.imports.batchCount)}</p>}
      </Panel>)}
    </div>}

    {!isNew && <>
      {byPeriod((view) => <DashboardTrendChart data={view.trend} periodLabel={view.periodLabel} />)}

      <div className="grid items-start gap-4 xl:grid-cols-2">
        <Panel title="Retornos" description="Feitos nos últimos 7 dias e agendados para os próximos.">
          {byPeriod((view) => <>
            <p className="mt-2 text-caption text-ink-3">Concluídos no período <strong className="ml-1 text-body font-semibold tabular-nums text-ink">{view.metrics.goalActuals.followUpsCompleted}</strong></p>
            <FollowUpChart overdue={view.metrics.overdue.length} today={view.metrics.dueToday.length} completed={completedByDay} upcoming={upcomingByDay} />
            {view.metrics.overdue.length + view.metrics.dueToday.length + view.metrics.upcoming.length > 0 && <details className="mt-3 border-t border-line pt-1">
              <summary className="flex min-h-tap cursor-pointer items-center text-caption font-semibold text-brand-ink desk:min-h-9">Ver as empresas</summary>
              <div className="mt-2 grid gap-4">
                {[
                  { id: 'overdue', title: 'Em atraso', list: view.metrics.overdue, empty: 'Nenhum retorno vencido.', overdue: true },
                  { id: 'today', title: 'Para hoje', list: view.metrics.dueToday, empty: 'Nenhum retorno para hoje.' },
                  { id: 'upcoming', title: 'Próximos', list: view.metrics.upcoming, empty: 'Nenhum retorno futuro pendente.', upcoming: true }
                ].map((group) => <section key={group.id} className="min-w-0" aria-labelledby={`${group.id}-followups-heading`}>
                  <h3 id={`${group.id}-followups-heading`} className="text-caption font-semibold text-ink-2">{group.title} <span className="tabular-nums text-ink-3">{group.list.length}</span></h3>
                  <DashboardFollowUps followUps={group.list} empty={group.empty} nameFor={nameFor} overdue={group.overdue} upcoming={group.upcoming} />
                </section>)}
              </div>
            </details>}
          </>)}
        </Panel>

        <Panel title="Funil atual" description="Empresas em cada etapa do funil.">
          <FunnelChart main={mainFunnelStages.map(funnelItem)} auxiliary={auxiliaryFunnelStages.map(funnelItem)} />
        </Panel>
      </div>

      <Panel title="Desempenho da equipe" description={<>Resultados registrados · {byPeriod((view) => view.periodLabel.toLowerCase())}</>}>
        <div className="@container mt-3">
          {byPeriod((view) => view.teamRows.length ? <table className="block w-full border-collapse text-left @2xl:table">
            <thead className="hidden @2xl:table-header-group">
              <tr className="border-b border-line text-caption text-ink-3">
                <th className="pb-2 pr-3 font-semibold">Membro</th>
                {memberColumns.map((column) => <th key={column} className="px-2 pb-2 text-right font-semibold">{column}</th>)}
              </tr>
            </thead>
            <tbody className="block @2xl:table-row-group">
              {view.teamRows.map(([ownerId, result]) => <tr className="grid grid-cols-3 gap-x-3 gap-y-2 border-t border-line py-3 first:border-t-0 @2xl:table-row @2xl:py-0 @2xl:first:border-t" key={ownerId}>
                <th scope="row" className="col-span-3 text-body font-semibold text-ink [overflow-wrap:anywhere] @2xl:py-3 @2xl:pr-3">{nameFor(ownerId)}</th>
                {[result.approaches, result.interests, result.meetings, result.won, formatMoney(result.sales)].map((value, index) => <td key={memberColumns[index]} className={`min-w-0 text-body tabular-nums text-ink-2 [overflow-wrap:anywhere] @2xl:px-2 @2xl:py-3 @2xl:text-right ${index === 4 ? 'col-span-2 @2xl:whitespace-nowrap' : ''}`}>
                  <span className="block text-caption text-ink-3 @2xl:hidden">{memberColumns[index]}</span>{value}
                </td>)}
              </tr>)}
            </tbody>
          </table> : <p className="text-body text-ink-3">Ainda não há atividades neste período.</p>)}
        </div>
      </Panel>

      <Panel title="Meu desempenho" description={<>{user.name ?? 'Membro'} · {byPeriod((view) => view.periodLabel.toLowerCase())}</>}>
        <div className="@container">
          {byPeriod((view) => <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-3 @lg:grid-cols-4 @2xl:grid-cols-5">
            <Result label="Abordagens" value={view.mine.approaches} />
            <Result label="Interesses" value={view.mine.interests} />
            <Result label="Reuniões" value={view.mine.meetings} />
            <Result label="Vendas" value={view.mine.won} />
            <Result className="col-span-2 @lg:col-span-4 @2xl:col-span-1" label="Receita vendida" value={formatMoney(view.mine.sales)} />
          </dl>)}
        </div>
      </Panel>
    </>}

    <footer className="border-t border-line pt-4 text-caption text-ink-3 [overflow-wrap:anywhere]">
      <span className="font-semibold text-ink-2">{companyName}</span> · Prospecção e funil
    </footer>
  </section></DashboardPeriodProvider>;
}
