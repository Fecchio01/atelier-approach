import { describe, expect, test } from 'vitest';

import { channelConversion, memberLabel, plural } from '../../lib/labels';
import { formatReportNote } from '../../lib/report-notes';

describe('wording on screen and in the PDF', () => {
  test.each([[0, '0 abordagens'], [1, '1 abordagem'], [2, '2 abordagens']])('plural of %d', (count, text) => {
    expect(plural(count, 'abordagem', 'abordagens')).toBe(text);
  });

  test('a channel with a sale and no approach in the period has no rate', () => {
    expect(channelConversion({ approaches: 0, conversionRate: 0 })).toBe('sem taxa');
    expect(channelConversion({ approaches: 4, conversionRate: 0.25 })).toBe('25%');
    expect(channelConversion({ approaches: 3, conversionRate: 0 })).toBe('0%');
  });

  test('a person without a profile is never shown as an internal identifier', () => {
    expect(memberLabel('system:cadence', null)).toBe('Automação');
    expect(memberLabel('unknown', undefined)).toBe('Sem responsável');
    expect(memberLabel('6f1c', null)).toBe('Membro da equipe');
    expect(memberLabel('6f1c', 'Ana')).toBe('Ana');
  });

  test('an older note that stored a stage code is shown in words', () => {
    expect(formatReportNote('Negócio reaberto para IN_CONVERSATION; venda revertida.')).toBe('Negócio reaberto para Em conversa; venda revertida.');
  });

  test('an older note that says "lead" is shown as a company', () => {
    expect(formatReportNote('Lead reaberto para CONTACTED.')).toBe('Empresa reaberta para Abordado.');
    expect(formatReportNote('Lead descartado.')).toBe('Empresa descartada.');
    expect(formatReportNote('Follow-up agendado.')).toBe('Retorno agendado.');
    expect(formatReportNote('Follow-up reagendado.')).toBe('Retorno reagendado.');
  });
});
