import { describe, expect, test } from 'vitest';

import { openedLabel, whenLabel } from '../../lib/proposals/link-labels';

// 15h in Brasília.
const now = new Date('2027-01-10T18:00:00Z');

describe('quando foi aberta', () => {
  test('diz hoje, ontem ou a data, no horário de Brasília', () => {
    expect(whenLabel('2027-01-10T17:32:00Z', now)).toBe('hoje às 14:32');
    expect(whenLabel('2027-01-10T02:05:00Z', now)).toBe('ontem às 23:05');
    expect(whenLabel('2027-01-03T12:00:00Z', now)).toBe('em 03/01 às 09:00');
  });

  test('conta as vezes só quando passam de uma', () => {
    expect(openedLabel({ openCount: 0, lastOpenedAt: null }, now)).toBe('Ainda não foi aberta');
    expect(openedLabel({ openCount: 1, lastOpenedAt: '2027-01-10T17:32:00Z' }, now)).toBe('Aberta hoje às 14:32');
    expect(openedLabel({ openCount: 3, lastOpenedAt: '2027-01-10T17:32:00Z' }, now)).toBe('Aberta hoje às 14:32 · 3 vezes');
  });
});
