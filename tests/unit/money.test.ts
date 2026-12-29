import { describe, expect, test } from 'vitest';

import { parseMoney } from '../../lib/company-fields';
import { parseGoalTargets } from '../../lib/goal-input';
import { applyGoalSuggestions } from '../../lib/goal-import-state';

describe('typed money', () => {
  test.each([
    ['1.500,50', 1500.5], ['1500,50', 1500.5], ['1500.50', 1500.5], ['1.500', 1500], ['1500', 1500],
    ['R$ 1.500,50', 1500.5], ['R$1500.50', 1500.5], ['R$\u00a01.500', 1500], ['1.234.567,8', 1234567.8], ['0', 0]
  ])('%s is %d', (typed, value) => expect(parseMoney(typed)).toBe(value));

  test.each(['', '  ', 'R$', '10 mil', '-5', '1.500.50', '1,555'])('"%s" is not read as a value', (typed) => {
    expect(parseMoney(typed)).toBeNull();
  });
});

describe('money targets typed in Metas', () => {
  test.each([['1.500', 1500], ['1.500,50', 1500.5], ['1500.50', 1500.5]])('revenue and MRR read %s', (typed, value) => {
    expect(parseGoalTargets({ revenue: typed, mrr: typed })).toMatchObject({ ok: true, targets: { revenue: value, mrr: value } });
  });
});

describe('money suggestions reviewed from a PDF', () => {
  test('a typed Brazilian value is applied as typed', () => {
    const { targets } = applyGoalSuggestions({}, [], [{ id: 'r', name: 'Receita', unit: 'R$', target: '1.500', current: '0', destination: 'revenue', icon: 'money' } as never]);
    expect(targets.revenue).toBe('1500');
  });
});
