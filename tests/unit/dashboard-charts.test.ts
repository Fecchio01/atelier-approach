import { describe, expect, test } from 'vitest';

import { countByDay, formatPercent, getGoalPace, getPeriodProgress } from '../../lib/dashboard-charts';

describe('dashboard charts', () => {
  test('tells whether a goal is on pace and what is left per day', () => {
    expect(getGoalPace(10, 100, 0.5, 4)).toMatchObject({ status: 'BEHIND', remaining: 90, perDay: 23 });
    expect(getGoalPace(48, 100, 0.5, 4).status).toBe('ON_TRACK');
    expect(getGoalPace(120, 100, 0.5, 4)).toMatchObject({ status: 'DONE', remaining: 0 });
  });

  test('measures the elapsed share of a period', () => {
    const start = new Date('2026-12-21T03:00:00Z');
    const end = new Date('2026-12-28T03:00:00Z');
    expect(getPeriodProgress(start, end, new Date('2026-12-24T15:00:00Z'))).toEqual({ elapsed: 0.5, daysLeft: 4 });
  });

  test('counts follow-ups per São Paulo day, from the requested offset', () => {
    const days = countByDay([new Date('2026-12-26T02:00:00Z'), new Date('2026-12-25T12:00:00Z')], new Date('2026-12-24T15:00:00Z'), 1, 2);
    expect(days.map(({ count }) => count)).toEqual([2, 0]);
  });
});

describe('formatPercent', () => {
  test.each([[0.4, '0,4%'], [33.33, '33,3%'], [50, '50%'], [0, '0%']])('shows %s as %s', (value, shown) => {
    expect(formatPercent(value)).toBe(shown);
  });
});
