/*
 * Limits, names and sums of a proposal, shared by the screen and the server.
 * The screen only shows what it adds up here: the server computes its own from the catalogue.
 */
import { parseMoney } from '../company-fields';

export const limits = { services: 20, quantity: 999, notes: 3000, deliveryTime: 120 };
/** Decimal(12,2): the largest value the database keeps. */
export const maxCents = 999_999_999_999;

export const statusLabels: Record<string, string> = {
  DRAFT: 'Rascunho', APPROVED: 'Pronta para enviar', SENT: 'Enviada', ACCEPTED: 'Aceita pelo cliente', REJECTED: 'Recusada pelo cliente', EXPIRED: 'Vencida'
};

/** "1.500,50" or "1500.50" in cents; null when it is not a value the database can keep. */
export function toCents(value: string | number): number | null {
  const amount = typeof value === 'number' ? value : parseMoney(value);
  if (amount === null || !Number.isFinite(amount) || amount < 0) return null;
  const cents = Math.round(amount * 100);
  // A number with a third decimal place is refused rather than rounded behind the person's back.
  return cents <= maxCents && Math.abs(cents - amount * 100) < 0.01 ? cents : null;
}

export function totalsOf(lines: ReadonlyArray<{ totalCents: number; billingType: string }>) {
  const sum = (monthly: boolean) => lines.reduce((total, line) => total + ((line.billingType === 'MONTHLY') === monthly ? line.totalCents : 0), 0);
  return { oneTimeCents: sum(false), monthlyCents: sum(true) };
}

export const money = (cents: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(cents / 100);

export const day = (value: string) => new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo' }).format(new Date(value));
