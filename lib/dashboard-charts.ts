const dayMs = 24 * 60 * 60 * 1000;

export type GoalPace = {
  /** Value the team should have reached by now to finish on target. */
  expected: number;
  remaining: number;
  perDay: number;
  status: 'DONE' | 'ON_TRACK' | 'BEHIND';
};

/** How far through a goal period we are, from 0 to 1, and the days left counting today. */
export function getPeriodProgress(start: Date, end: Date, now: Date) {
  const total = end.getTime() - start.getTime();
  const elapsed = total > 0 ? Math.min(1, Math.max(0, (now.getTime() - start.getTime()) / total)) : 1;
  return { elapsed, daysLeft: Math.max(0, Math.ceil((end.getTime() - now.getTime()) / dayMs)) };
}

export function getGoalPace(actual: number, target: number, elapsed: number, daysLeft: number): GoalPace {
  const expected = target * elapsed;
  const remaining = Math.max(0, target - actual);
  // A tenth of slack avoids flagging a goal as late over a single unit early in the period.
  const status = remaining === 0 ? 'DONE' : actual >= Math.floor(expected * 0.9) ? 'ON_TRACK' : 'BEHIND';
  return { expected, remaining, perDay: daysLeft > 0 ? Math.ceil(remaining / daysLeft) : remaining, status };
}

const percentNumber = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 1 });

/** One decimal, so a small conversion such as 0,4% does not read as 0%. */
export const formatPercent = (value: number) => `${percentNumber.format(value)}%`;

export type DayCount = { key: string; label: string; count: number };

/** Events per São Paulo calendar day, for `days` days starting `from` days from today. */
export function countByDay(dates: Date[], now: Date, from: number, days: number): DayCount[] {
  const keyOf = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit' });
  const weekday = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', weekday: 'short' });
  const counts = new Map<string, number>();
  for (const date of dates) counts.set(keyOf.format(date), (counts.get(keyOf.format(date)) ?? 0) + 1);
  return Array.from({ length: days }, (_, index) => {
    const date = new Date(now.getTime() + (from + index) * dayMs);
    const key = keyOf.format(date);
    return { key, label: `${weekday.format(date).replace('.', '')} ${key.slice(-2)}`, count: counts.get(key) ?? 0 };
  });
}
