import { describe, expect, test } from 'vitest';

import { cardNextAction, daysInStageLabel, formatCardValue } from '../../lib/crm-card';

const at = (value: string) => new Date(value);

describe('what a funnel card says', () => {
  test('shows the earliest of the pending task, return and meeting, with who owns it', () => {
    expect(cardNextAction({
      stage: 'MEETING', meetingAt: at('2027-01-05T12:00:00Z'), postFollowUpAt: null,
      followUps: [{ dueDate: at('2027-01-04T12:00:00Z'), ownerId: 'ana' }],
      crmTasks: [{ title: 'Enviar material', dueDate: at('2027-01-03T12:00:00Z'), assigneeId: 'bia' }]
    })).toEqual({ label: 'Enviar material', at: at('2027-01-03T12:00:00Z'), ownerId: 'bia' });
  });

  test('falls back to the finished return, and to nothing', () => {
    expect(cardNextAction({ stage: 'PROPOSAL', meetingAt: at('2027-01-05T12:00:00Z'), postFollowUpAt: null, followUps: [], crmTasks: [] })).toBeNull();
    expect(cardNextAction({ stage: 'PROPOSAL', meetingAt: null, postFollowUpAt: at('2027-01-01T12:00:00Z'), followUps: [] }))
      .toEqual({ label: 'Retorno feito', at: at('2027-01-01T12:00:00Z'), ownerId: null, done: true });
  });

  test('counts the days in the stage and writes money without empty cents', () => {
    const now = at('2027-01-10T12:00:00Z').getTime();
    expect(daysInStageLabel('2027-01-10T09:00:00Z', now)).toBe('Entrou hoje');
    expect(daysInStageLabel('2027-01-09T09:00:00Z', now)).toBe('1 dia na etapa');
    expect(daysInStageLabel('2027-01-01T09:00:00Z', now)).toBe('9 dias na etapa');
    // The stored total holds the first month, which is only said once.
    expect(formatCardValue({ saleValue: '4390.5', mrr: '890.5', holdsMonthly: true })).toBe('R$ 3.500 + R$ 890,50/mês');
    expect(formatCardValue({ saleValue: '890', mrr: '890', holdsMonthly: true })).toBe('R$ 890/mês');
    // Typed by hand, the sale and the monthly fee are two separate numbers.
    expect(formatCardValue({ saleValue: '3500', mrr: '890.5' })).toBe('R$ 3.500 + R$ 890,50/mês');
    expect(formatCardValue({ saleValue: '0', mrr: '890' })).toBe('R$ 890/mês');
    expect(formatCardValue(null)).toBeNull();
  });
});
