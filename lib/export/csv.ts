/*
 * CSV as Excel in Portuguese reads it: UTF-8 with BOM, ";", CRLF, decimal comma, dd/mm/aaaa.
 * This is also the one place that decides what must stay text so it never runs as a formula.
 */

type Money = { money: number | null };
type Day = { day: Date | null };
type Phone = { phone: string | null };
export type Cell = string | number | null | undefined | Money | Day | Phone;

export const money = (value: number | string | { toString(): string } | null | undefined): Money => ({ money: value === null || value === undefined ? null : Number(value) });
export const date = (value: Date | string | null | undefined): Day => ({ day: value ? new Date(value) : null });
export const phone = (value: string | null | undefined): Phone => ({ phone: value ?? null });

const dayFormat = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric' });
const decimal = (value: string) => value.replace('.', ',');

// =, +, -, @ (and their full-width forms) after any blanks; or a text that opens with a tab or a break.
const formula = /^(?:\s*[=+\-@＝＋－＠]| *[\t\r\n])/;
const asText = (value: string) => formula.test(value) ? `'${value}` : value;

function dashed(local: string) {
  return local.length >= 8 ? `${local.slice(0, -4)}-${local.slice(-4)}` : local;
}

/** A number typed with no punctuation, written so that it cannot be read as a quantity. */
function grouped(digits: string): string {
  if (/^0[3589]00\d{6,7}$/.test(digits)) return `${digits.slice(0, 4)} ${digits.slice(4, 7)} ${digits.slice(7)}`;
  if (/^55\d{10,11}$/.test(digits)) return `(+55) ${digits.slice(2, 4)} ${dashed(digits.slice(4))}`;
  if (/^0\d{10,11}$/.test(digits)) return `(${digits.slice(0, 3)}) ${dashed(digits.slice(3))}`;
  if (/^[1-9]\d{9,10}$/.test(digits)) return `(${digits.slice(0, 2)}) ${dashed(digits.slice(2))}`;
  return digits.replace(/(\d{4})(?=\d)/g, '$1 ').replace(/^(\d{2})(?=\d{1,2}$)/, '$1 ');
}

/** A leading "+" or bare digits would be turned into a number; anything else is already text. */
function phoneText(value: string) {
  const typed = value.trim();
  const digits = typed.replace(/\D/g, '');
  if (digits.length < 6 || !/^\+?[\d\s().-]+$/.test(typed) || /^[-.]/.test(typed)) return asText(value);
  if (/^\d+$/.test(typed)) return grouped(digits);
  if (!typed.startsWith('+')) return typed;
  const rest = typed.slice(1).trim();
  if (!rest.startsWith('55')) return `(+${rest})`;
  const national = rest.slice(2).trim();
  if (!/^\d+$/.test(national)) return `(+55) ${national}`;
  return grouped(`55${national}`);
}

function text(cell: Cell): string {
  if (cell === null || cell === undefined) return '';
  if (typeof cell === 'number') return Number.isFinite(cell) ? decimal(String(cell)) : '';
  if (typeof cell === 'string') return asText(cell);
  if ('money' in cell) return cell.money === null || !Number.isFinite(cell.money) ? '' : decimal(cell.money.toFixed(2));
  if ('day' in cell) return cell.day && !Number.isNaN(cell.day.valueOf()) ? dayFormat.format(cell.day) : '';
  return cell.phone ? phoneText(cell.phone) : '';
}

const quoted = (value: string) => /[";\r\n\t]|^ | $/.test(value) ? `"${value.replaceAll('"', '""')}"` : value;

export function csv(rows: Cell[][]) {
  return `\uFEFF${rows.map((row) => `${row.map((cell) => quoted(text(cell))).join(';')}\r\n`).join('')}`;
}
