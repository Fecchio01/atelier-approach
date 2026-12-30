// Which period Relatórios is showing, so the screen and its spreadsheet never disagree.
import { prisma } from './db';
import { formatPercent } from './dashboard-charts';
import { getGoalPeriodWindow, selectGoalPeriod, type GoalPeriodWindow } from './goal-periods';
import type { WeeklyMonthlyReport } from './reports';

export const reportGoalSelect = {
  periodKind: true, periodStart: true, periodEnd: true,
  approachesTarget: true, interestsTarget: true, meetingsTarget: true, proposalsSentTarget: true,
  salesTarget: true, revenueTarget: true, mrrTarget: true,
  followUpsCompletedTarget: true, conversionRateTarget: true, customGoals: true
} as const;

export function parsePeriodStart(value?: string) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isNaN(date.valueOf()) ? null : date;
}

/** `start` asks for a saved cycle; without it, or when it is gone, the running one. */
export async function loadReportWindow(kind: 'WEEKLY' | 'MONTHLY', start: Date | null, now: Date) {
  const [settings, activeGoal, requestedGoal] = await Promise.all([
    prisma.teamGoalSettings.findUnique({ where: { id: 'team' } }),
    prisma.goal.findFirst({
      where: { ownerId: '__team__', periodKind: kind, periodStart: { lte: now }, periodEnd: { gt: now } },
      select: reportGoalSelect,
      orderBy: { periodStart: 'desc' }
    }),
    start
      ? prisma.goal.findFirst({ where: { ownerId: '__team__', periodKind: kind, periodStart: start }, select: reportGoalSelect })
      : Promise.resolve(null)
  ]);
  const activeWindow: GoalPeriodWindow = activeGoal
    ? { kind, start: activeGoal.periodStart, end: activeGoal.periodEnd }
    : getGoalPeriodWindow(kind, now, settings?.monthlyStartDay ?? 1);
  const selectedGoal = selectGoalPeriod(start, requestedGoal, activeGoal);
  const selectedWindow: GoalPeriodWindow = selectedGoal ? { kind, start: selectedGoal.periodStart, end: selectedGoal.periodEnd } : activeWindow;
  return { requestedGoal, activeWindow, selectedGoal, selectedWindow };
}

/** The conversion as the screen writes it; null when there is no rate to speak of. */
export function conversionText(report: WeeklyMonthlyReport) {
  if (report.conversion.reportedRate !== undefined) return `${new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 }).format(report.conversion.reportedRate)}%`;
  if (report.conversion.approaches > 0 || report.conversion.rateSource === 'reported') return formatPercent(report.goalActuals.conversionRate);
  return null;
}
