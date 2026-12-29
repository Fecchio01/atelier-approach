import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/lib/auth';

import { GoalCharts } from '@/components/charts/goal-charts';
import { PageHeading } from '@/components/ui';
import { parseCustomGoalMetrics } from '@/lib/custom-goals';
import { prisma } from '@/lib/db';
import { getGoalPeriodWindow, type GoalPeriodWindow } from '@/lib/goal-periods';
import { getTeamGoalActualsByPeriod, getTeamGoalProgress, getTeamGoalTargets } from '@/lib/metrics';
import { getPeriodProgress } from '@/lib/dashboard-charts';
import { canManage } from '@/lib/roles';
import { getImportedMetricTotalsForExactRange } from '@/lib/metric-imports';
import { GoalCenter } from './goal-center';

export const dynamic = 'force-dynamic';

const teamOwnerId = '__team__';

export default async function GoalsPage() {
  const user = await getCurrentUser();
  if (!user) redirect('/login');
  const now = new Date();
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
      followUpsCompletedTarget: true, conversionRateTarget: true, customGoals: true
    },
    orderBy: { periodStart: 'desc' }
    })
  ]);

  const monthlyStartDay = settings?.monthlyStartDay ?? 1;
  const savedWeeklyGoal = goals.find((goal) => goal.periodKind === 'WEEKLY' && goal.periodStart <= now && goal.periodEnd > now);
  const weeklyPeriod: GoalPeriodWindow = savedWeeklyGoal
    ? { kind: 'WEEKLY', start: savedWeeklyGoal.periodStart, end: savedWeeklyGoal.periodEnd }
    : getGoalPeriodWindow('WEEKLY', now, monthlyStartDay);
  const savedMonthlyGoal = goals.find((goal) => goal.periodKind === 'MONTHLY' && goal.periodStart <= now && goal.periodEnd > now);
  const monthlyPeriod: GoalPeriodWindow = savedMonthlyGoal
    ? { kind: 'MONTHLY', start: savedMonthlyGoal.periodStart, end: savedMonthlyGoal.periodEnd }
    : getGoalPeriodWindow('MONTHLY', now, monthlyStartDay);
  const weeklyGoal = savedWeeklyGoal;
  const withParsedCustomGoals = (goal: (typeof goals)[number] | undefined) => {
    if (!goal) return null;
    const parsed = parseCustomGoalMetrics(goal.customGoals);
    return { ...goal, customGoals: parsed.ok ? parsed.goals : [] };
  };
  const [[weeklyActuals, monthlyActuals], [weeklyImported, monthlyImported]] = await Promise.all([
    getTeamGoalActualsByPeriod([weeklyPeriod, monthlyPeriod], now),
    Promise.all([
      getImportedMetricTotalsForExactRange(weeklyPeriod.start, weeklyPeriod.end),
      getImportedMetricTotalsForExactRange(monthlyPeriod.start, monthlyPeriod.end)
    ])
  ]);

  const summaryOf = (goal: (typeof goals)[number] | undefined, actuals: typeof weeklyActuals, period: GoalPeriodWindow) =>
    <GoalCharts progress={getTeamGoalProgress(actuals, getTeamGoalTargets(goal))} hasApproaches={actuals.approaches > 0} showTime={false} {...getPeriodProgress(period.start, period.end, now)} />;

  return <section className="mx-auto max-w-6xl space-y-4 p-page pt-6 md:pt-10">
    <PageHeading
      eyebrow="Planejamento da equipe"
      title="Metas da equipe"
      description="O que o time quer alcançar em cada ciclo, e quanto já foi."
    />
    <GoalCenter
      weeklyPeriod={weeklyPeriod}
      monthlyPeriod={monthlyPeriod}
      weeklyGoal={withParsedCustomGoals(weeklyGoal)}
      monthlyGoal={withParsedCustomGoals(savedMonthlyGoal)}
      monthlyStartDay={monthlyStartDay}
      now={now}
      weeklyActuals={weeklyActuals}
      monthlyActuals={monthlyActuals}
      weeklyCustomActuals={weeklyImported.customTotals}
      monthlyCustomActuals={monthlyImported.customTotals}
      weeklySummary={summaryOf(weeklyGoal, weeklyActuals, weeklyPeriod)}
      monthlySummary={summaryOf(savedMonthlyGoal, monthlyActuals, monthlyPeriod)}
      canEdit={canManage(user)}
    />
  </section>;
}
