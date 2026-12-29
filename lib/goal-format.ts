import type { GoalMetricKey } from './metrics';

// Money is written in full, whatever its size; cents only when there are any.
const whole = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });
const cents = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const number = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 });

export const formatMoney = (value: number) => (Number.isInteger(value) ? whole : cents).format(value);

export function formatGoalValue(key: GoalMetricKey, value: number) {
  if (key === 'revenue' || key === 'mrr') return formatMoney(value);
  return key === 'conversionRate' ? `${number.format(value)}%` : number.format(value);
}

export const conversionAbove100 = 'Passa de 100% quando há venda de empresa abordada em outro período.';
