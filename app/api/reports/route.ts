import { getCurrentUser } from '../../../lib/auth';
import { closeCurrentDailyReport, getDailyReportForDate, reopenCurrentDailyReport } from '../../../lib/daily-reports';
import { buildRecommendations, buildReport, type DailyReportSnapshot, type WeeklyMonthlyReport } from '../../../lib/reports';
import { createReportPdf, type ReportPdfSection } from '../../../lib/report-pdf';
import { loadLosses } from '../../../lib/loss-data';
import { getMemberProfiles } from '../../../lib/member-profile';
import { getTeamGoalProgress, getTeamGoalTargets, type GoalMetricKey } from '../../../lib/metrics';
import { normalizeFunnelStage, stageLabels } from '../../../lib/funnel';
import { getGoalPeriodWindow } from '../../../lib/goal-periods';
import { formatPercent } from '../../../lib/dashboard-charts';
import { prisma } from '../../../lib/db';
import { canManage, forbiddenMessage } from '../../../lib/roles';
import { activityLabels, channelConversion, channelLabels, memberLabel, plural } from '../../../lib/labels';
import { formatReportNote } from '../../../lib/report-notes';

function parseDate(value: string | null) {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const date = new Date(`${value}T00:00:00.000Z`);
  return Number.isNaN(date.valueOf()) ? null : date;
}

const dateFormatter = new Intl.DateTimeFormat('pt-BR', {
  timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric'
});
const timeFormatter = new Intl.DateTimeFormat('pt-BR', {
  timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit'
});
const moneyFormatter = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 2 });
const numberFormatter = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 });
const teamOwnerId = '__team__';
const goalSelect = {
  approachesTarget: true, interestsTarget: true, meetingsTarget: true,
  proposalsSentTarget: true,
  salesTarget: true, revenueTarget: true, mrrTarget: true,
  followUpsCompletedTarget: true, conversionRateTarget: true
} as const;
const metricLabels: Record<GoalMetricKey, string> = {
  approaches: 'Abordagens', interests: 'Interesses', meetings: 'Reuniões e retornos', proposalsSent: 'Propostas enviadas', sales: 'Vendas',
  revenue: 'Receita vendida', mrr: 'Mensalidade (MRR)', followUpsCompleted: 'Retornos concluídos', conversionRate: 'Conversão'
};

function localDateKey(value: Date) {
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit'
  }).formatToParts(value);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((item) => item.type === type)?.value ?? '';
  return `${part('year')}-${part('month')}-${part('day')}`;
}

function parseLocalDate(value: string | null) {
  if (!value || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return null;
  const parsed = new Date(`${value}T12:00:00.000Z`);
  return !Number.isNaN(parsed.valueOf()) && localDateKey(parsed) === value ? parsed : null;
}

function parseInstant(value: string | null) {
  const match = value?.match(/^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2}):(\d{2})(?:\.(\d{1,3}))?(Z|([+-])(\d{2}):(\d{2}))$/i);
  if (!match) return null;
  const [, yearText, monthText, dayText, hourText, minuteText, secondText, , zone, , offsetHourText, offsetMinuteText] = match;
  const year = Number(yearText);
  const month = Number(monthText);
  const day = Number(dayText);
  const hour = Number(hourText);
  const minute = Number(minuteText);
  const second = Number(secondText);
  const calendarDate = new Date(Date.UTC(year, month - 1, day));
  if (calendarDate.getUTCFullYear() !== year || calendarDate.getUTCMonth() !== month - 1 || calendarDate.getUTCDate() !== day) return null;
  if (hour > 23 || minute > 59 || second > 59) return null;
  if (zone.toUpperCase() !== 'Z' && (Number(offsetHourText) > 23 || Number(offsetMinuteText) > 59)) return null;
  const parsed = new Date(match[0]);
  return Number.isNaN(parsed.valueOf()) ? null : parsed;
}

function sameRange(firstStart: Date, firstEnd: Date, secondStart: Date, secondEnd: Date) {
  return firstStart.getTime() === secondStart.getTime() && firstEnd.getTime() === secondEnd.getTime();
}

async function isValidPeriodRange(period: 'week' | 'month', from: Date, to: Date) {
  if (period === 'week') {
    const expected = getGoalPeriodWindow('WEEKLY', from, 1);
    if (sameRange(from, to, expected.start, expected.end)) return true;
    const savedGoal = await prisma.goal.findFirst({
      where: { ownerId: teamOwnerId, periodKind: 'WEEKLY', periodStart: from },
      select: { periodStart: true, periodEnd: true }
    });
    return Boolean(savedGoal && sameRange(from, to, savedGoal.periodStart, savedGoal.periodEnd));
  }

  const settings = await prisma.teamGoalSettings.findUnique({ where: { id: 'team' }, select: { monthlyStartDay: true } });
  const savedGoal = await prisma.goal.findFirst({
    where: { ownerId: teamOwnerId, periodKind: 'MONTHLY', periodStart: from },
    select: { periodStart: true, periodEnd: true }
  });
  const monthlyStartDay = settings?.monthlyStartDay ?? 1;
  try {
    const configured = getGoalPeriodWindow('MONTHLY', from, monthlyStartDay);
    if (sameRange(from, to, configured.start, configured.end)) return true;
  } catch {
    return false;
  }

  return Boolean(savedGoal && sameRange(from, to, savedGoal.periodStart, savedGoal.periodEnd));
}

const channelLine = (item: { channel: keyof typeof channelLabels; approaches: number; wins: number; conversionRate: number }) =>
  `${channelLabels[item.channel]}: ${plural(item.approaches, 'abordagem', 'abordagens')}, ${plural(item.wins, 'ganho', 'ganhos')}, ${item.approaches ? `${channelConversion(item)} de conversão` : 'sem taxa de conversão'}`;

const memberLine = (item: { approaches: number; interests: number; meetings: number; wins: number; mrr: number }, name: string, revenue: number) =>
  `${name}: ${plural(item.approaches, 'abordagem', 'abordagens')}, ${plural(item.interests, 'interesse', 'interesses')}, ${plural(item.meetings, 'reunião', 'reuniões')}, ${plural(item.wins, 'venda', 'vendas')}, ${moneyFormatter.format(revenue)} em receita, ${moneyFormatter.format(item.mrr)} de MRR`;

function downloadPdf(bytes: Uint8Array, filename: string) {
  return new Response(Buffer.from(bytes), {
    headers: {
      'Content-Type': 'application/pdf',
      'Content-Disposition': `attachment; filename="${filename}"`,
      'Cache-Control': 'private, no-store'
    }
  });
}

function createDailyPdfSections(snapshot: DailyReportSnapshot): ReportPdfSection[] {
  const summary = snapshot.summary;
  return [
    ...(snapshot.imports ? [{
      title: 'Resultados importados',
      lines: [
        `${plural(snapshot.imports.batchCount, 'lote considerado', 'lotes considerados')} até o fechamento; valores sem atribuição a membros ou canais.`,
        ...Object.entries(snapshot.imports.totals).map(([key, value]) => `${metricLabels[key as GoalMetricKey]}: ${key === 'revenue' || key === 'mrr' ? moneyFormatter.format(value ?? 0) : numberFormatter.format(value ?? 0)}`),
        ...Object.entries(snapshot.imports.customTotals).map(([, value], index) => `Indicador personalizado ${index + 1}: ${numberFormatter.format(value)}`)
      ]
    }] : []),
    { title: 'Resumo do dia', lines: [
      `Abordagens: ${summary.approaches}`,
      `Interesses: ${summary.interests}`,
      `Reuniões e retornos: ${summary.meetings}`,
      // Days closed before this count existed do not carry it.
      `Propostas enviadas: ${summary.proposalsSent ?? 0}`,
      `Vendas: ${summary.sales}`,
      `Receita vendida: ${moneyFormatter.format(summary.revenue)}`,
      `Mensalidade (MRR): ${moneyFormatter.format(summary.mrr)}`,
      `Retornos concluídos: ${summary.followUpsCompleted}`,
      `Conversão: ${formatPercent(summary.conversionRate)}`
    ] },
    { title: 'Atividades por canal', lines: summary.channels.map(channelLine) },
    { title: 'Desempenho da equipe', lines: summary.members.map((member) =>
      memberLine(member, memberLabel(member.memberId, member.memberName), member.revenue)
    ) },
    { title: 'Ações do dia', lines: snapshot.actions.map((action) => {
      const details = [action.actorId ? memberLabel(action.actorId, action.actorName) : action.actorName, action.channel ? channelLabels[action.channel] : null].filter(Boolean).join(' - ');
      return [
        `${timeFormatter.format(new Date(action.occurredAt))} - ${activityLabels[action.type]} - ${action.leadName}`,
        details,
        action.note ? `Nota: ${formatReportNote(action.note)}` : null
      ].filter(Boolean).join(' | ');
    }) }
  ];
}

async function createPeriodPdfSections(period: 'week' | 'month', report: WeeklyMonthlyReport, from: Date, to: Date) {
  const kind = period === 'week' ? 'WEEKLY' : 'MONTHLY';
  const goal = await prisma.goal.findFirst({ where: { ownerId: teamOwnerId, periodKind: kind, periodStart: from }, select: goalSelect });
  const profiles = await getMemberProfiles();
  const losses = await loadLosses(from, to);
  const targets = getTeamGoalTargets(goal);
  const progress = getTeamGoalProgress(report.goalActuals, targets);
  const profilesById = new Map(profiles.map((profile) => [profile.id, profile.name]));
  const formatMetric = (key: GoalMetricKey, value: number) => key === 'revenue' || key === 'mrr'
    ? moneyFormatter.format(value)
    : key === 'conversionRate' ? `${numberFormatter.format(value)}%` : numberFormatter.format(value);
  const goalRows = (Object.keys(metricLabels) as GoalMetricKey[]).map((key) => {
    const item = progress[key];
    const target = item.target === null ? 'sem meta' : formatMetric(key, item.target);
    const ratio = item.ratio === null ? '' : ` - ${Math.round(item.ratio * 100)}% da meta`;
    return `${metricLabels[key]}: ${formatMetric(key, item.actual)} / ${target}${ratio}`;
  });
  const recommendations = buildRecommendations(report);
  return [
    ...(report.imports.batchCount > 0 ? [{
      title: 'Resultados importados',
      lines: [`${plural(report.imports.batchCount, 'lote agregado', 'lotes agregados')} à equipe para o período; sem atribuição a membros ou canais.`]
    }] : []),
    { title: 'Meta da equipe', lines: goalRows },
    { title: 'Resumo do período', lines: [
      `Abordagens: ${report.conversion.approaches}`,
      `Interesses: ${report.goalActuals.interests}`,
      `Reuniões e retornos: ${report.goalActuals.meetings}`,
      `Ganhos: ${report.conversion.wins}`,
      `Conversão: ${report.conversion.approaches || report.conversion.rateSource === 'reported' ? report.conversion.reportedRate !== undefined ? `${numberFormatter.format(report.conversion.reportedRate)}%` : formatPercent(report.goalActuals.conversionRate) : 'sem abordagens'}`,
      `Receita vendida: ${moneyFormatter.format(report.revenue.sales)}`,
      `Mensalidade (MRR): ${moneyFormatter.format(report.revenue.mrr)}`,
      `Retornos: ${plural(report.followUps.pending, 'pendente', 'pendentes')}, ${plural(report.followUps.completed, 'concluído', 'concluídos')}, ${plural(report.followUps.cancelled, 'cancelado', 'cancelados')}, ${plural(report.followUps.overdue, 'vencido', 'vencidos')}`
    ] },
    { title: 'Motivos de perda', lines: losses.total
      ? losses.reasons.map((item) => `${item.label}: ${plural(item.count, 'empresa', 'empresas')} (${formatPercent(item.percent)})`)
      : ['Nenhuma perda neste período.'] },
    { title: 'Por canal', lines: report.channels.map(channelLine) },
    { title: 'Funil atual', lines: report.funnel.map((item) =>
      `${stageLabels[normalizeFunnelStage(item.stage)]}: ${plural(item.leads, 'empresa', 'empresas')}`
    ) },
    { title: 'Por membro', lines: report.members.map((item) =>
      memberLine(item, memberLabel(item.memberId, profilesById.get(item.memberId)), item.sales)
    ) },
    { title: 'Resumo de anotações', lines: [
      `${plural(report.notes.total, 'anotação registrada', 'anotações registradas')} no período.`,
      ...report.notes.recent.slice(0, 8).map((note) => `Nota: ${note}`)
    ] },
    { title: 'Pontos de atenção', lines: recommendations.length
      ? recommendations.map((item) => `${item.message} Base: ${item.basis}`)
      : ['Nenhum ponto de atenção disparado pelas regras atuais.'] }
  ];
}

async function exportPdf(searchParams: URLSearchParams) {
  const period = searchParams.get('period');
  const exportedAt = new Date();

  if (period === 'day') {
    const reference = parseLocalDate(searchParams.get('date'));
    if (!reference) return Response.json({ error: 'Informe uma data diária válida.' }, { status: 400 });
    const report = await getDailyReportForDate(reference);
    if (!report) return Response.json({ error: 'Feche o dia antes de exportar o relatório diário.' }, { status: 404 });
    const date = localDateKey(report.dayStart);
    const bytes = await createReportPdf({
      title: 'Relatório diário',
      subtitle: `Data: ${dateFormatter.format(report.dayStart)} - Fechado às ${timeFormatter.format(report.closedAt)}`,
      exportedAt,
      sections: createDailyPdfSections(report.snapshot)
    });
    return downloadPdf(bytes, `relatorio-diario-${date}.pdf`);
  }

  if (period !== 'week' && period !== 'month') {
    return Response.json({ error: 'Escolha o período diário, semanal ou mensal.' }, { status: 400 });
  }
  const from = parseInstant(searchParams.get('from'));
  const to = parseInstant(searchParams.get('to'));
  if (!from || !to || from >= to || !await isValidPeriodRange(period, from, to)) {
    return Response.json({ error: 'Informe um período semanal ou mensal válido.' }, { status: 400 });
  }

  const report = await buildReport({ from, to });
  const kind = period === 'week' ? 'WEEKLY' : 'MONTHLY';
  const sections = await createPeriodPdfSections(period, report, from, to);
  const kindLabel = period === 'week' ? 'semanal' : 'mensal';
  const rangeLabel = `${dateFormatter.format(from)} a ${dateFormatter.format(new Date(to.getTime() - 1))}`;
  const bytes = await createReportPdf({
    title: `Relatório ${kindLabel}`,
    subtitle: `Período: ${rangeLabel} - ${kind === 'WEEKLY' ? 'ciclo semanal da equipe' : 'ciclo mensal configurado pela equipe'}`,
    exportedAt,
    sections
  });
  const rangeStart = localDateKey(from);
  const rangeEnd = localDateKey(new Date(to.getTime() - 1));
  return downloadPdf(bytes, `relatorio-${kindLabel}-${rangeStart}-${rangeEnd}.pdf`);
}

export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user) return Response.json({ error: 'Não autorizado.' }, { status: 401 });

  const { searchParams } = new URL(request.url);
  if (searchParams.get('format') === 'pdf') return exportPdf(searchParams);

  const from = parseDate(searchParams.get('from'));
  const to = parseDate(searchParams.get('to'));
  if (!from || !to || from >= to) {
    return Response.json({ error: 'Informe um período válido com datas inicial e final.' }, { status: 400 });
  }

  const report = await buildReport({ from, to });
  return Response.json({ report, recommendations: buildRecommendations(report) });
}

export async function POST() {
  try {
    const user = await getCurrentUser();
    if (!user) return Response.json({ error: 'Não autorizado.' }, { status: 401 });

    const result = await closeCurrentDailyReport(user.id);
    return Response.json(result);
  } catch {
    return Response.json({ error: 'Não foi possível fechar o dia. Tente novamente.' }, { status: 500 });
  }
}

export async function DELETE() {
  const user = await getCurrentUser();
  if (!user) return Response.json({ error: 'Não autorizado.' }, { status: 401 });
  // Reopening erases the saved report of the day.
  if (!canManage(user)) return Response.json({ error: forbiddenMessage }, { status: 403 });

  try {
    const reopened = await reopenCurrentDailyReport();
    if (!reopened) return Response.json({ error: 'O dia não está fechado.' }, { status: 404 });
    return Response.json({ reopened: true });
  } catch {
    return Response.json({ error: 'Não foi possível reabrir o dia. Tente novamente.' }, { status: 500 });
  }
}
