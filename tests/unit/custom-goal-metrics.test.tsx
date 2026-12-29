import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, test, vi } from 'vitest';

vi.stubGlobal('React', React);

import { CustomGoalMetricRow } from '../../app/(app)/metas/custom-goal-metrics';
import type { GoalMetricActuals } from '../../lib/metrics';

describe('custom goal imported progress', () => {
  test('shows imported results on the exact custom indicator without editing the target', () => {
    const html = renderToStaticMarkup(<CustomGoalMetricRow
      goal={{ id: 'approved-cars', name: 'Carros aprovados', unit: 'carros', target: 20, current: 1, icon: 'car', group: 'vehicles', source: 'manual' }}
      index={0}
      actuals={{ approaches: 0, interests: 0, meetings: 0, proposalsSent: 0, sales: 0, revenue: 0, mrr: 0, followUpsCompleted: 0, conversionRate: 0 } satisfies GoalMetricActuals}
      importedCurrent={3}
      isEditing={false}
      onToggle={() => undefined}
      onChange={() => undefined}
      onCommit={() => undefined}
      onRemove={() => undefined}
    />);

    expect(html).toContain('Carros aprovados: 4 carros de 20 carros');
    expect(html).toContain('inclui resultado do PDF');
    expect(html).toContain('de 20 carros');
    // Past 100% or not, the number is written beside the ring.
    expect(html).toContain('20%');
  });

  test('does not add an imported result twice to an indicator fed by the team totals', () => {
    const html = renderToStaticMarkup(<CustomGoalMetricRow
      goal={{ id: 'auto', name: 'Empresas abordadas', target: 10, current: 0, icon: 'target', source: 'approaches' }}
      index={0}
      // The totals already include the 3 approaches imported from the PDF.
      actuals={{ approaches: 5, interests: 0, meetings: 0, proposalsSent: 0, sales: 0, revenue: 0, mrr: 0, followUpsCompleted: 0, conversionRate: 0 } satisfies GoalMetricActuals}
      importedCurrent={3}
      isEditing={false}
      onToggle={() => undefined}
      onChange={() => undefined}
      onCommit={() => undefined}
      onRemove={() => undefined}
    />);

    expect(html).toContain('Empresas abordadas: 5 de 10');
    expect(html).not.toContain('inclui resultado do PDF');
  });

  test('shows someone who cannot change goals the progress without edit or delete', () => {
    const html = renderToStaticMarkup(<CustomGoalMetricRow
      goal={{ id: 'extra-metric', name: 'Conversas humanas', target: 10, current: 2, icon: 'target', source: 'manual' }}
      index={0}
      actuals={{ approaches: 0, interests: 0, meetings: 0, proposalsSent: 0, sales: 0, revenue: 0, mrr: 0, followUpsCompleted: 0, conversionRate: 0 } satisfies GoalMetricActuals}
      canEdit={false}
      isEditing={false}
      onToggle={() => undefined}
      onChange={() => undefined}
      onCommit={() => undefined}
      onRemove={() => undefined}
    />);

    expect(html).toContain('Conversas humanas: 2 de 10');
    expect(html).not.toContain('<button');
  });

  test('makes the persistent custom-indicator delete action explicit', () => {
    const html = renderToStaticMarkup(<CustomGoalMetricRow
      goal={{ id: 'extra-metric', name: 'Conversas humanas', target: 10, current: 2, icon: 'target', source: 'manual' }}
      index={0}
      actuals={{ approaches: 0, interests: 0, meetings: 0, proposalsSent: 0, sales: 0, revenue: 0, mrr: 0, followUpsCompleted: 0, conversionRate: 0 } satisfies GoalMetricActuals}
      isEditing={false}
      onToggle={() => undefined}
      onChange={() => undefined}
      onCommit={() => undefined}
      onRemove={() => undefined}
    />);

    expect(html).toContain('>Excluir</span></button>');
    expect(html).toContain('aria-label="Excluir indicador Conversas humanas"');
  });
});
