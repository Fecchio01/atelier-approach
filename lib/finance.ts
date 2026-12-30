import { prisma } from './db';
import { getGoalPeriodWindow } from './goal-periods';
import { getImportedMetricTotalsForExactRange } from './metric-imports';
import { listSales, sumSalesMrr, type Sale } from './sales';

export type FinanceCycle = {
  start: Date;
  end: Date;
  count: number;
  sales: number;
  mrr: number;
  /** The part of the totals that came from imported results, which name no company. */
  imported: { count: number; sales: number; mrr: number };
};

type SavedCycle = { periodStart: Date; periodEnd: Date };

/**
 * The last monthly cycles, oldest first, cut exactly where Painel and Relatórios cut them: a saved
 * cycle (which may have been closed by hand) wins over the configured day of the month.
 */
export function monthlyCycles(now: Date, count: number, startDay: number, saved: SavedCycle[]) {
  const cycles: { start: Date; end: Date }[] = [];
  let moment = now;
  let limit: Date | null = null;
  while (cycles.length < count) {
    const goal = saved.filter((item) => item.periodStart <= moment && item.periodEnd > moment)
      .sort((first, second) => second.periodStart.getTime() - first.periodStart.getTime())[0];
    let start: Date;
    let end: Date;
    if (goal) ({ periodStart: start, periodEnd: end } = goal);
    else {
      ({ start, end } = getGoalPeriodWindow('MONTHLY', moment, startDay));
      // Never over a saved cycle that ended inside the configured month.
      for (const item of saved) if (item.periodEnd > start && item.periodEnd <= moment) start = item.periodEnd;
    }
    if (limit && end > limit) end = limit;
    cycles.unshift({ start, end });
    limit = start;
    moment = new Date(start.getTime() - 1);
  }
  return cycles;
}

const cents = (value: number) => Math.round(value * 100);
const total = (sales: Sale[], key: 'saleValue' | 'mrr') => sales.reduce((sum, sale) => sum + cents(sale[key]), 0);

/** Everything Financeiro shows about sales; an export of the period can read the same. */
export async function loadFinance(now: Date, count = 6) {
  const [settings, saved] = await Promise.all([
    prisma.teamGoalSettings.findUnique({ where: { id: 'team' }, select: { monthlyStartDay: true } }),
    prisma.goal.findMany({ where: { ownerId: '__team__', periodKind: 'MONTHLY', periodStart: { lte: now } }, select: { periodStart: true, periodEnd: true } })
  ]);
  const windows = monthlyCycles(now, count, settings?.monthlyStartDay ?? 1, saved);
  // Up to the end of the cycle: a client registered today carries noon as its time.
  const until = windows.at(-1)!.end;
  const [sales, allMrr, imports] = await Promise.all([
    listSales(until, windows[0].start),
    sumSalesMrr(until),
    Promise.all(windows.map(({ start, end }) => getImportedMetricTotalsForExactRange(start, end)))
  ]);
  const cycles: FinanceCycle[] = windows.map(({ start, end }, index) => {
    const inside = sales.filter((sale) => sale.occurredAt >= start && sale.occurredAt < end);
    const { totals } = imports[index];
    const imported = { count: totals.sales ?? 0, sales: totals.revenue ?? 0, mrr: totals.mrr ?? 0 };
    return {
      start, end, imported,
      count: inside.length + imported.count,
      sales: (total(inside, 'saleValue') + cents(imported.sales)) / 100,
      mrr: (total(inside, 'mrr') + cents(imported.mrr)) / 100
    };
  });
  const current = cycles.at(-1)!;
  return { cycles, latest: sales.filter((sale) => sale.occurredAt >= current.start), allMrr };
}
