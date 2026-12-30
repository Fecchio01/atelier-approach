import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/lib/auth';
import { canManage } from '@/lib/roles';
import { channelConversion, channelLabels, memberLabel, plural } from '@/lib/labels';
import Link from 'next/link';
import { CaretLeftIcon, CaretRightIcon } from '@phosphor-icons/react/dist/ssr';

import { TeamGoalProgress } from '@/components/team-goal-progress';
import { DailyCloseControl } from '@/components/daily-close-control';
import { DailyReportView } from '@/components/daily-report-view';
import { ReportPdfDownload } from '@/components/report-pdf-download';
import { ReportPeriodNavigation } from '@/components/report-period-navigation';
import { buttonClass, Card, PageHeading } from '@/components/ui';
import { ReportsMotionSurface } from '@/components/reports-motion-surface';
import { Disclosure, Panel, RowList, Stat } from '@/components/report-parts';
import { ReportActions } from '@/components/report-actions';
import { ReportLosses } from '@/components/report-losses';
import { ResultImporter } from '../metas/result-importer';
import { parseCustomGoalMetrics } from '@/lib/custom-goals';
import { getDailyReportForDate, listRecentDailyReports } from '@/lib/daily-reports';
import { getMemberProfiles } from '@/lib/member-profile';
import { normalizeFunnelStage, stageLabels } from '@/lib/funnel';
import { getTeamGoalProgress, getTeamGoalTargets } from '@/lib/metrics';
import { prisma } from '@/lib/db';
import { formatPercent } from '@/lib/dashboard-charts';
import { getGoalPeriodWindow, selectGoalPeriod, type GoalPeriodWindow } from '@/lib/goal-periods';
import { buildRecommendations, buildReport } from '@/lib/reports';
import { loadLosses } from '@/lib/loss-data';
import { conversionAbove100, formatMoney } from '@/lib/goal-format';

export const dynamic = 'force-dynamic';

type Period = 'week' | 'month';
const teamOwnerId = '__team__';
const percent = (value: number) => formatPercent(value * 100);
const percentPrecise = (value: number) => `${new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 }).format(value)}%`;

function parsePeriodStart(value?: string) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.valueOf()) ? null : date;
}

function dateRangeLabel(window: GoalPeriodWindow) {
  const date = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric' });
  return `${date.format(window.start)} a ${date.format(new Date(window.end.getTime() - 1))}`;
}

function localDateParam(value: Date) {
  const parts = new Intl.DateTimeFormat('en', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(value);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((item) => item.type === type)?.value ?? '';
  return `${part('year')}-${part('month')}-${part('day')}`;
}

function parseLocalDate(value: string | undefined, fallback: Date) {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return fallback;
  const parsed = new Date(`${value}T12:00:00.000Z`);
  return !Number.isNaN(parsed.valueOf()) && localDateParam(parsed) === value ? parsed : fallback;
}

export default async function ReportsPage({ searchParams }: { searchParams: Promise<{ period?: string; start?: string; date?: string }> }) {
  const user = await getCurrentUser();
  if (!user) redirect('/login');
  const manages = canManage(user);
  const { period: requestedPeriod, start: requestedStart, date: requestedDate } = await searchParams;
  const now = new Date();
  const today = localDateParam(now);
  const todayHref = `/relatorios?period=day&date=${today}`;
  if (requestedPeriod === 'day') {
    const reference = parseLocalDate(requestedDate, now);
    const date = localDateParam(reference);
    const isToday = date === today;
    const [report, recent, todayReport] = await Promise.all([
      getDailyReportForDate(reference),
      listRecentDailyReports(),
      isToday ? Promise.resolve(null) : getDailyReportForDate(now)
    ]);
    return <DailyReportView date={date} report={report} recent={recent} todayReport={isToday ? Boolean(report) : Boolean(todayReport)} todayHref={todayHref} canReopen={manages} />;
  }

  const period: Period = requestedPeriod === 'month' ? 'month' : 'week';
  const kind = period === 'week' ? 'WEEKLY' : 'MONTHLY';
  const start = parsePeriodStart(requestedStart);
  const goalSelect = {
    periodKind: true, periodStart: true, periodEnd: true,
    approachesTarget: true, interestsTarget: true, meetingsTarget: true, proposalsSentTarget: true,
    salesTarget: true, revenueTarget: true, mrrTarget: true,
    followUpsCompletedTarget: true, conversionRateTarget: true, customGoals: true
  } as const;
  const [settings, activeGoal, requestedGoal] = await Promise.all([
    prisma.teamGoalSettings.findUnique({ where: { id: 'team' } }),
    prisma.goal.findFirst({
      where: { ownerId: teamOwnerId, periodKind: kind, periodStart: { lte: now }, periodEnd: { gt: now } },
      select: goalSelect,
      orderBy: { periodStart: 'desc' }
    }),
    start
      ? prisma.goal.findFirst({ where: { ownerId: teamOwnerId, periodKind: kind, periodStart: start }, select: goalSelect })
      : Promise.resolve(null)
  ]);

  const monthlyStartDay = settings?.monthlyStartDay ?? 1;
  const activeWindow: GoalPeriodWindow = activeGoal
    ? { kind, start: activeGoal.periodStart, end: activeGoal.periodEnd }
    : getGoalPeriodWindow(kind, now, monthlyStartDay);
  const selectedGoal = selectGoalPeriod(start, requestedGoal, activeGoal);
  const selectedWindow: GoalPeriodWindow = selectedGoal ? { kind, start: selectedGoal.periodStart, end: selectedGoal.periodEnd } : activeWindow;
  const [report, previousGoal, nextGoal, profiles, dailyReport, losses] = await Promise.all([
    buildReport({ from: selectedWindow.start, to: selectedWindow.end }),
    prisma.goal.findFirst({
      where: { ownerId: teamOwnerId, periodKind: kind, periodStart: { lt: selectedWindow.start } },
      select: goalSelect,
      orderBy: { periodStart: 'desc' }
    }),
    prisma.goal.findFirst({
      where: { ownerId: teamOwnerId, periodKind: kind, periodStart: { gt: selectedWindow.start, lte: activeWindow.start } },
      select: goalSelect,
      orderBy: { periodStart: 'asc' }
    }),
    getMemberProfiles(),
    getDailyReportForDate(now),
    loadLosses(selectedWindow.start, selectedWindow.end)
  ]);
  const recommendations = buildRecommendations(report);
  const nameFor = (memberId: string) => memberLabel(memberId, profiles.find((profile) => profile.id === memberId)?.name);
  const progress = getTeamGoalProgress(report.goalActuals, getTeamGoalTargets(selectedGoal));
  const parsedCustomGoals = parseCustomGoalMetrics(selectedGoal?.customGoals);
  const customGoals = parsedCustomGoals.ok ? parsedCustomGoals.goals : [];
  const viewingCurrent = selectedWindow.start.getTime() === activeWindow.start.getTime();
  const pdfHref = `/api/reports?format=pdf&period=${period}&from=${encodeURIComponent(selectedWindow.start.toISOString())}&to=${encodeURIComponent(selectedWindow.end.toISOString())}`;

  const hasRate = report.conversion.approaches > 0 || report.conversion.rateSource === 'reported';
  const rateValue = report.conversion.reportedRate ?? report.goalActuals.conversionRate;
  const conversion = !hasRate ? '—' : report.conversion.reportedRate !== undefined ? percentPrecise(report.conversion.reportedRate) : formatPercent(report.goalActuals.conversionRate);
  const conversionDetail = report.conversion.rateSource === 'reported' ? 'Informada no PDF de resultados'
    : !hasRate ? 'Sem abordagens no período'
      : rateValue > 100 ? `${plural(report.conversion.wins, 'ganho', 'ganhos')} para ${plural(report.conversion.approaches, 'abordagem', 'abordagens')}. ${conversionAbove100}`
        : 'Ganhos ÷ abordagens';
  const targetCount = Object.values(progress).filter((item) => item.target !== null).length;
  const cycleHref = (periodStart: Date) => `/relatorios?period=${period}&start=${encodeURIComponent(periodStart.toISOString())}`;

  return <ReportsMotionSurface testId="reports-page-canvas" className="mx-auto max-w-5xl space-y-4 p-page pt-6 md:pt-10">
    <PageHeading eyebrow="Relatórios comerciais" title="Relatórios" description="O que aconteceu no período, contado a partir do funil." action={<div className="flex flex-wrap items-center gap-2"><ReportPdfDownload href={pdfHref} /><ReportActions manages={manages} /></div>} />
    <ReportPeriodNavigation activePeriod={viewingCurrent ? period : null} date={today} />

    <div>
      <p className="text-body text-ink-3 [overflow-wrap:anywhere]">Período analisado: <strong className="font-semibold text-ink">{dateRangeLabel(selectedWindow)}</strong>{selectedGoal ? ' · meta salva' : ' · sem meta configurada'}</p>
      {(previousGoal || nextGoal || !viewingCurrent) && <nav aria-label="Navegar pelos ciclos salvos" className="mt-1 flex flex-wrap gap-x-2 gap-y-1">
        {previousGoal ? <Link href={cycleHref(previousGoal.periodStart)} className={buttonClass('quiet', '-ml-4')}><CaretLeftIcon size={14} weight="bold" aria-hidden="true" />Anterior · {dateRangeLabel({ kind, start: previousGoal.periodStart, end: previousGoal.periodEnd })}</Link> : null}
        {nextGoal ? <Link href={cycleHref(nextGoal.periodStart)} className={buttonClass('quiet')}>Próximo · {dateRangeLabel({ kind, start: nextGoal.periodStart, end: nextGoal.periodEnd })}<CaretRightIcon size={14} weight="bold" aria-hidden="true" /></Link> : null}
        {!viewingCurrent ? <Link href={`/relatorios?period=${period}`} className={buttonClass('quiet')}>Voltar ao ciclo atual</Link> : null}
      </nav>}
      {start && !requestedGoal ? <p role="status" className="mt-1 text-body text-warning">Esse ciclo salvo não foi encontrado. Exibindo o período atual.</p> : null}
    </div>

    <Card className="@container p-4 md:p-5">
      <dl className="grid grid-cols-6 gap-x-4 gap-y-4">
        <Stat large className="col-span-6 @md:col-span-3" label="Receita vendida" value={formatMoney(report.revenue.sales)} detail="Negócios ganhos no período" />
        <Stat large className="col-span-6 @md:col-span-3" label="MRR" value={formatMoney(report.revenue.mrr)} detail="Receita mensal desses negócios" />
        <Stat className="col-span-3 border-t border-line pt-3 @md:col-span-2" label="Abordagens" value={report.conversion.approaches} detail="Empresas abordadas pela primeira vez" />
        <Stat className="col-span-3 border-t border-line pt-3 @md:col-span-2" label="Interesses" value={report.goalActuals.interests} detail="Chegaram a Qualificado" />
        <Stat className="col-span-3 border-t border-line pt-3 @md:col-span-2" label="Reuniões" value={report.goalActuals.meetings} detail="Avanços para reunião" />
        <Stat className="col-span-3 border-t border-line pt-3 @md:col-span-2" label="Ganhos" value={report.conversion.wins} detail="Negócios ganhos" />
        <Stat className="col-span-6 border-t border-line pt-3 @md:col-span-4" label="Conversão" value={conversion} detail={conversionDetail} />
      </dl>
      {report.imports.batchCount > 0 && <p role="status" className="mt-3 border-t border-line pt-3 text-caption text-ink-3">Totais da equipe incluem {plural(report.imports.batchCount, 'lote', 'lotes')} de resultados importados neste intervalo. Os valores não são atribuídos a membros ou canais.</p>}
    </Card>

    <div className="grid items-start gap-4 lg:grid-cols-2">
      <ReportLosses losses={losses} />
      <Panel id="attention-title" title="Pontos de atenção" description="Regras simples sobre as contagens desta tela; não são previsões.">
        <ul className="mt-3 divide-y divide-line">{recommendations.length ? recommendations.map((recommendation) => <li className="py-2.5 first:pt-0 last:pb-0" key={recommendation.metric}><p className="text-body font-semibold text-ink">{recommendation.message}</p><p className="text-caption text-ink-3">Base: {recommendation.basis}</p></li>) : <li className="text-body text-ink-3">Nada pede atenção neste período.</li>}</ul>
      </Panel>
    </div>

    <Panel id="follow-ups-title" title="Follow-ups" description="Pendentes e vencidos pela data marcada; concluídos pela data de conclusão.">
      <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-3 sm:grid-cols-4">
        <Stat label="Pendentes" value={report.followUps.pending} />
        <Stat label="Vencidos" value={report.followUps.overdue} />
        <Stat label="Concluídos" value={report.followUps.completed} />
        <Stat label="Cancelados" value={report.followUps.cancelled} />
      </dl>
    </Panel>

    <DailyCloseControl initiallyClosed={Boolean(dailyReport)} reportHref={todayHref} canReopen={manages} />

    <div className="space-y-2">
      <Disclosure title="Por canal" hint={report.channels.length ? report.channels.map((item) => channelLabels[item.channel]).join(', ') : 'Nenhuma abordagem no período'}>
        <RowList empty="Nenhuma abordagem registrada neste período." rows={report.channels.map((item) => ({ key: item.channel, name: channelLabels[item.channel], values: [['Abordagens', item.approaches], ['Ganhos', item.wins], ['Conversão', channelConversion(item)]] }))} />
        {report.channels.some((item) => item.conversionRate > 1) && <p className="mt-3 text-caption text-ink-3">{conversionAbove100}</p>}
      </Disclosure>
      <Disclosure title="Por membro" hint={report.members.length ? plural(report.members.length, 'pessoa com atividade', 'pessoas com atividade') : 'Nenhuma atividade no período'}>
        <RowList empty="Nenhuma atividade registrada neste período." rows={report.members.map((item) => ({ key: item.memberId, name: nameFor(item.memberId), values: [['Abordagens', item.approaches], ['Interesses', item.interests], ['Reuniões', item.meetings], ['Vendas', item.wins], ['Receita', formatMoney(item.sales)]] }))} />
      </Disclosure>
      <Disclosure title="Funil atual" hint="Onde as empresas estão agora, sem filtro de período">
        <ul className="divide-y divide-line">{report.funnel.map((item) => <li key={item.stage} className="flex items-baseline justify-between gap-3 py-2"><span className="text-body text-ink-2">{stageLabels[normalizeFunnelStage(item.stage)]}</span><span className="text-body font-semibold tabular-nums text-ink">{item.leads}</span></li>)}</ul>
      </Disclosure>
      <Disclosure title="Resumo de anotações" hint={`${plural(report.notes.total, 'anotação registrada', 'anotações registradas')} no período`}>
        <ul className="divide-y divide-line">{report.notes.recent.length ? report.notes.recent.slice(0, 8).map((note, index) => <li className="py-2 text-body text-ink-2 [overflow-wrap:anywhere]" key={`${note}-${index}`}>{note}</li>) : <li className="text-body text-ink-3">Nenhuma anotação registrada.</li>}</ul>
      </Disclosure>
      <Disclosure title="Meta deste período" hint={targetCount ? `${plural(targetCount, 'meta definida', 'metas definidas')}. Para mudar, use Metas.` : 'Sem meta configurada'}>
        <TeamGoalProgress progress={progress} hasApproaches={report.goalActuals.approaches > 0} />
        <Link href="/metas" className={buttonClass('quiet', 'mt-2 -ml-4')}>Editar metas</Link>
      </Disclosure>
    </div>

    {manages && <div id="importar" className="scroll-mt-24"><ResultImporter customGoals={customGoals} /></div>}
  </ReportsMotionSurface>;
}
