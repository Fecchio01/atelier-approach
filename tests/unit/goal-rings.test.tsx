import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, test, vi } from 'vitest';

vi.stubGlobal('React', React);

import { GoalCharts } from '../../components/charts/goal-charts';
import { getTeamGoalProgress, type GoalMetricActuals, type TeamGoalTargets } from '../../lib/metrics';

const zero: GoalMetricActuals = { approaches: 0, interests: 0, meetings: 0, proposalsSent: 0, sales: 0, revenue: 0, mrr: 0, followUpsCompleted: 0, conversionRate: 0 };
const noTargets: TeamGoalTargets = { approaches: null, interests: null, meetings: null, proposalsSent: null, sales: null, revenue: null, mrr: null, followUpsCompleted: null, conversionRate: null };
const render = (actuals: Partial<GoalMetricActuals>, targets: Partial<TeamGoalTargets>, time = { elapsed: 0.5, daysLeft: 3 }) =>
  renderToStaticMarkup(<GoalCharts progress={getTeamGoalProgress({ ...zero, ...actuals }, { ...noTargets, ...targets })} hasApproaches={(actuals.approaches ?? 0) > 0} {...time} />)
    .replace(/\u00a0/g, ' ');

/** What a person reads: the markup without its tags. */
const read = (html: string) => html.replace(/<[^>]+>/g, '');

describe('goal rings', () => {
  test('writes millions in full, never abbreviated or cut', () => {
    const html = render({ revenue: 12_345_678 }, { revenue: 20_000_000 });

    expect(read(html)).toContain('R$ 12.345.678 de R$ 20.000.000');
    expect(read(html)).not.toMatch(/\bmil\b/);
    expect(html).not.toContain('truncate');
  });

  test('says in words where each goal stands, not only by colour', () => {
    const html = render({ approaches: 1, meetings: 2, sales: 4 }, { approaches: 30, meetings: 4, sales: 3 });

    expect(read(html)).toContain('1 de 30');
    expect(html).toContain('3% · Atrás do ritmo');
    expect(html).toContain('50% · No ritmo');
    expect(html).toContain('133% · Meta batida');
    expect(html).toContain('1 acima da meta');
  });

  test('tells that the period is over when a goal was not reached in time', () => {
    expect(render({ approaches: 1 }, { approaches: 30 }, { elapsed: 1, daysLeft: 0 })).toContain('Prazo encerrado');
  });

  test('explains a conversion above 100% in one sentence', () => {
    const explanation = 'Passa de 100% quando há venda de empresa abordada em outro período.';

    expect(render({ approaches: 1, conversionRate: 200 }, { conversionRate: 10 })).toContain(explanation);
    expect(render({ approaches: 2, conversionRate: 50 }, { conversionRate: 10 })).not.toContain(explanation);
    // Without a conversion goal the number is still on screen.
    expect(render({ approaches: 1, conversionRate: 200 }, {})).toContain(explanation);
  });

  test('takes every ring colour from the theme variables', () => {
    const html = render({ revenue: 1, approaches: 1, meetings: 1, sales: 1 }, { revenue: 2, approaches: 2, meetings: 2, sales: 2 });

    expect(html).not.toMatch(/#[0-9a-f]{6}/i);
    expect(html).toContain('var(--ui-brand-ink)');
  });

  test('keeps the results of metrics without a goal', () => {
    const html = render({ interests: 7 }, { approaches: 10 });

    expect(html).toContain('Interesses');
    expect(html).toContain('Sem meta');
    expect(html).toContain('>7<');
  });
});

describe('goal rings on the Painel', () => {
  test('keeps the three main goals in view and the rest one tap away', () => {
    const html = renderToStaticMarkup(<GoalCharts compact progress={getTeamGoalProgress(zero, { ...noTargets, revenue: 1, approaches: 1, meetings: 1, sales: 1 })} hasApproaches elapsed={0} daysLeft={3} />);

    expect(html.split('<details')[0]).toContain('Reuniões');
    expect(html.split('<details')[0]).not.toContain('Vendas');
    expect(html.split('<details')[1]).toContain('Vendas');
    expect(html).toContain('Ver as outras 6 metas e indicadores');
  });
});

describe('where the team should be today', () => {
  test('is marked on the ring, explained and said in words', () => {
    const html = render({ approaches: 3 }, { approaches: 30 });

    expect(html.match(/data-pace="/g)).toHaveLength(1);
    expect(read(html)).toContain('O traço no anel marca o ritmo de hoje');
    expect(read(html)).toContain('Ritmo de hoje: 15');
  });

  test('is not marked once the period is over, nor on a rate', () => {
    expect(render({ approaches: 1 }, { approaches: 30 }, { elapsed: 1, daysLeft: 0 })).not.toContain('data-pace');
    expect(render({ approaches: 1, conversionRate: 10 }, { conversionRate: 20 })).not.toContain('data-pace');
  });
});
