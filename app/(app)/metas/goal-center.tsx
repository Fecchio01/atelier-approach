'use client';

import { useEffect, useRef, useState, type ReactNode } from 'react';

import { readGoalPeriodSelection, writeGoalPeriodSelection, type GoalPeriodSelection } from '@/lib/goal-period-selection';
import type { CustomGoalMetric } from '@/lib/custom-goals';
import type { GoalMetricActuals } from '@/lib/metrics';
import type { GoalPeriodWindow } from '@/lib/goal-periods';
import { GoalForm } from './goal-form';

type GoalRecord = {
  approachesTarget: number | null;
  interestsTarget: number | null;
  meetingsTarget: number | null;
  proposalsSentTarget: number | null;
  salesTarget: number | null;
  revenueTarget: number | null;
  mrrTarget: number | null;
  followUpsCompletedTarget: number | null;
  conversionRateTarget: number | null;
  customGoals: CustomGoalMetric[];
} | null;

export function GoalCenter({
  weeklyPeriod,
  monthlyPeriod,
  weeklyGoal,
  monthlyGoal,
  monthlyStartDay,
  now,
  weeklyActuals,
  monthlyActuals,
  weeklyCustomActuals,
  monthlyCustomActuals,
  weeklySummary,
  monthlySummary,
  canEdit = false
}: {
  weeklyPeriod: GoalPeriodWindow;
  monthlyPeriod: GoalPeriodWindow;
  weeklyGoal: GoalRecord;
  monthlyGoal: GoalRecord;
  monthlyStartDay: number;
  now: Date;
  weeklyActuals: GoalMetricActuals;
  monthlyActuals: GoalMetricActuals;
  weeklyCustomActuals: Record<string, number>;
  monthlyCustomActuals: Record<string, number>;
  weeklySummary?: ReactNode;
  monthlySummary?: ReactNode;
  canEdit?: boolean;
}) {
  const [selectedKind, setSelectedKind] = useState<'WEEKLY' | 'MONTHLY'>('WEEKLY');
  const selectionChangedByUser = useRef(false);

  useEffect(() => {
    if (selectionChangedByUser.current) return;
    try {
      setSelectedKind(readGoalPeriodSelection(window.localStorage));
    } catch {
      // Keep the weekly default if browser storage is unavailable.
    }
  }, []);

  function selectPeriod(kind: GoalPeriodSelection) {
    selectionChangedByUser.current = true;
    setSelectedKind(kind);
    try {
      writeGoalPeriodSelection(window.localStorage, kind);
    } catch {
      // The selected period still works for this visit if storage is unavailable.
    }
  }

  return <div>
    <div role="tablist" aria-label="Período das metas" className="grid auto-cols-fr grid-flow-col rounded-control bg-surface-2 p-0.5 sm:inline-grid sm:min-w-64">
      {([['WEEKLY', 'Semanal'], ['MONTHLY', 'Mensal']] as const).map(([kind, label]) => <button
        key={kind}
        id={`goal-tab-${kind.toLowerCase()}`}
        type="button"
        role="tab"
        aria-selected={selectedKind === kind}
        aria-controls={`goal-panel-${kind.toLowerCase()}`}
        onClick={() => selectPeriod(kind)}
        className={`min-h-tap rounded-[calc(var(--radius-control)-2px)] px-4 text-body desk:min-h-8 ${selectedKind === kind ? 'bg-surface-3 font-semibold text-ink shadow-raised' : 'text-ink-3 hover:text-ink'}`}
      >{label}</button>)}
    </div>

    <div id="goal-panel-weekly" role="tabpanel" aria-labelledby="goal-tab-weekly" hidden={selectedKind !== 'WEEKLY'} className="mt-4">
      <GoalForm key={`WEEKLY:${weeklyPeriod.start.toISOString()}`} kind="WEEKLY" period={weeklyPeriod} goal={weeklyGoal} actuals={weeklyActuals} customActuals={weeklyCustomActuals} monthlyStartDay={monthlyStartDay} now={now} summary={weeklySummary} canEdit={canEdit} />
    </div>
    <div id="goal-panel-monthly" role="tabpanel" aria-labelledby="goal-tab-monthly" hidden={selectedKind !== 'MONTHLY'} className="mt-4">
      <GoalForm key={`MONTHLY:${monthlyPeriod.start.toISOString()}`} kind="MONTHLY" period={monthlyPeriod} goal={monthlyGoal} actuals={monthlyActuals} customActuals={monthlyCustomActuals} monthlyStartDay={monthlyStartDay} now={now} summary={monthlySummary} canEdit={canEdit} />
    </div>
  </div>;
}
