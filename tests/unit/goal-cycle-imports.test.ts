import { afterAll, beforeEach, describe, expect, test, vi } from 'vitest';

vi.mock('@/lib/auth', () => ({ getCurrentUser: async () => ({ id: 'ana' }) }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));

import { closeGoalCycle, saveMonthlyGoal } from '../../app/(app)/metas/actions';
import { initialGoalActionState } from '../../app/(app)/metas/goal-form-state';
import { prisma } from '../../lib/db';
import { createMetricImport, getImportedMetricTotalsForExactRange } from '../../lib/metric-imports';

// Sao Paulo local midnights.
const day = (value: string) => new Date(`${value}T03:00:00.000Z`);
const at = (value: string) => vi.setSystemTime(new Date(value));

async function clear() {
  await prisma.metricImportBatch.deleteMany({ where: { ownerId: '__team__' } });
  await prisma.goal.deleteMany({ where: { ownerId: '__team__' } });
  await prisma.teamGoalSettings.deleteMany({ where: { id: 'team' } });
}

async function cycle(kind: 'WEEKLY' | 'MONTHLY') {
  const goal = await prisma.goal.findFirstOrThrow({ where: { ownerId: '__team__', periodKind: kind, periodStart: { lte: new Date() }, periodEnd: { gt: new Date() } } });
  return getImportedMetricTotalsForExactRange(goal.periodStart, goal.periodEnd);
}

function importResults(periodStart: Date, periodEnd: Date, value: number) {
  return createMetricImport({
    fileName: 'resultado.pdf', periodStart, periodEnd, actorId: 'ana', confirmAdditional: true,
    rows: [{ metricKey: 'approaches', customGoalId: null, label: 'Abordagens', unit: null, value }]
  });
}

beforeEach(async () => {
  vi.useFakeTimers({ toFake: ['Date'] });
  await clear();
});

afterAll(async () => {
  vi.useRealTimers();
  await clear();
});

describe('imports after closing a cycle', () => {
  test('add to the new monthly cycle when the PDF still carries the calendar month', async () => {
    at('2031-03-12T15:00:00.000Z');
    await importResults(day('2031-03-01'), day('2031-04-01'), 7);
    await expect(closeGoalCycle('MONTHLY')).resolves.toMatchObject({ status: 'saved' });
    at('2031-03-12T16:00:00.000Z');

    await importResults(day('2031-03-01'), day('2031-04-01'), 3);

    expect((await cycle('MONTHLY')).totals.approaches).toBe(3);
    await expect(getImportedMetricTotalsForExactRange(day('2031-03-01'), new Date('2031-03-12T15:00:00.000Z')))
      .resolves.toMatchObject({ totals: { approaches: 7 } });
  });
});

function saveStartDay(monthlyStartDay: number) {
  const form = new FormData();
  form.set('monthlyStartDay', String(monthlyStartDay));
  return saveMonthlyGoal(initialGoalActionState, form);
}

describe('changing the start day of the monthly cycle', () => {
  test.each([
    ['with a goal already saved', true],
    ['before any goal was saved', false]
  ])('keeps the imports of the running cycle %s', async (_label, goalSaved) => {
    at('2031-03-12T15:00:00.000Z');
    if (goalSaved) await saveStartDay(1);
    await importResults(day('2031-03-01'), day('2031-04-01'), 7);

    await expect(saveStartDay(20)).resolves.toMatchObject({ status: 'saved' });

    expect((await cycle('MONTHLY')).totals.approaches).toBe(7);
  });
});
