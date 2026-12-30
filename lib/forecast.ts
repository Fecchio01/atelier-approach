// Pure: the arithmetic of the revenue forecast. Database reads live in forecast-data.
import { auxiliaryFunnelStages, mainFunnelStages, normalizeFunnelStage } from './funnel';

/** Closed cases (won or discarded) a stage needs before its rate is used. */
export const minimumOutcomes = 10;

export type Amounts = { proposals: number; oneTimeCents: number; monthlyCents: number };
export type OpenByStage = Amounts & { stage: string };
/** Companies that went through a stage and already ended, and how many of them were won. */
export type StageOutcomes = { stage: string; decided: number; won: number };

export type Forecast = {
  open: Amounts;
  /** Null when no open value sits in a stage with enough history. */
  expected: { oneTimeCents: number; monthlyCents: number } | null;
  /** Open value in stages without enough history: outside the estimate. */
  left: Amounts;
  /** In funnel order. `rate` is null below the minimum. */
  stages: (OpenByStage & { decided: number; won: number; rate: number | null })[];
};

const stageOrder: readonly string[] = [...mainFunnelStages, ...auxiliaryFunnelStages];
const nothing = (): Amounts => ({ proposals: 0, oneTimeCents: 0, monthlyCents: 0 });

function add(total: Amounts, item: Amounts) {
  total.proposals += item.proposals;
  total.oneTimeCents += item.oneTimeCents;
  total.monthlyCents += item.monthlyCents;
}

export function buildForecast(openRows: OpenByStage[], history: StageOutcomes[]): Forecast {
  const byStage = new Map<string, Amounts>();
  for (const row of openRows) {
    const stage = normalizeFunnelStage(row.stage);
    if (!byStage.has(stage)) byStage.set(stage, nothing());
    add(byStage.get(stage)!, row);
  }
  const outcomes = new Map(history.map((row) => [row.stage, row]));
  const open = nothing();
  const left = nothing();
  let oneTime = 0;
  let monthly = 0;
  let estimated = false;
  const stages = [...byStage.entries()]
    .sort(([first], [second]) => stageOrder.indexOf(first) - stageOrder.indexOf(second))
    .map(([stage, amounts]) => {
      const { decided = 0, won = 0 } = outcomes.get(stage) ?? {};
      const rate = decided >= minimumOutcomes ? won / decided : null;
      add(open, amounts);
      if (rate === null) add(left, amounts);
      else {
        estimated = true;
        oneTime += amounts.oneTimeCents * rate;
        monthly += amounts.monthlyCents * rate;
      }
      return { stage, ...amounts, decided, won, rate };
    });
  return { open, left, stages, expected: estimated ? { oneTimeCents: Math.round(oneTime), monthlyCents: Math.round(monthly) } : null };
}
