import { describe, expect, test } from 'vitest';

import { buildForecast, minimumOutcomes } from '../../lib/forecast';

const open = (stage: string, oneTimeCents: number, monthlyCents = 0, proposals = 1) => ({ stage, proposals, oneTimeCents, monthlyCents });

describe('revenue forecast', () => {
  test('each open value is weighted by how often its stage ended in a sale', () => {
    const forecast = buildForecast(
      [open('PROPOSAL', 100_000, 20_000, 2), open('MEETING', 50_000)],
      [{ stage: 'PROPOSAL', decided: 20, won: 5 }, { stage: 'MEETING', decided: 10, won: 8 }]
    );
    // 25% of 1.000,00 plus 80% of 500,00; monthly values on their own.
    expect(forecast.expected).toEqual({ oneTimeCents: 65_000, monthlyCents: 5_000 });
    expect(forecast.open).toEqual({ proposals: 3, oneTimeCents: 150_000, monthlyCents: 20_000 });
    expect(forecast.left).toEqual({ proposals: 0, oneTimeCents: 0, monthlyCents: 0 });
  });

  test('a stage with less than the minimum of closed cases stays out, and is reported', () => {
    expect(minimumOutcomes).toBe(10);
    const forecast = buildForecast(
      [open('PROPOSAL', 100_000), open('QUALIFIED', 30_000, 1_000)],
      [{ stage: 'PROPOSAL', decided: 10, won: 5 }, { stage: 'QUALIFIED', decided: 9, won: 9 }]
    );
    expect(forecast.expected).toEqual({ oneTimeCents: 50_000, monthlyCents: 0 });
    expect(forecast.left).toEqual({ proposals: 1, oneTimeCents: 30_000, monthlyCents: 1_000 });
    expect(forecast.stages.map((item) => [item.stage, item.rate])).toEqual([['QUALIFIED', null], ['PROPOSAL', 0.5]]);
  });

  test('without enough history anywhere there is no estimate, only the open total', () => {
    const forecast = buildForecast([open('PROPOSAL', 100_000)], []);
    expect(forecast.expected).toBeNull();
    expect(forecast.open.oneTimeCents).toBe(100_000);
    expect(forecast.stages[0]).toMatchObject({ decided: 0, won: 0, rate: null });
  });

  test('nothing open gives nothing to estimate, and legacy stage names are joined', () => {
    expect(buildForecast([], []).expected).toBeNull();
    const forecast = buildForecast([open('INTEREST', 100), open('IN_CONVERSATION', 100)], [{ stage: 'IN_CONVERSATION', decided: 10, won: 10 }]);
    expect(forecast.stages).toHaveLength(1);
    expect(forecast.expected).toEqual({ oneTimeCents: 200, monthlyCents: 0 });
  });
});
