export const parseList = (value: string) => value.split(/[,\n;]/).map((item) => item.trim()).filter(Boolean);

/** "Niterói - RJ" or "Niterói/RJ" per line; null marks a line that could not be read. */
export const parseCities = (value: string) => value.split('\n').map((line) => line.trim()).filter(Boolean).map((line) => {
  const match = line.match(/^(.+?)\s*[-/,]\s*([A-Za-z]{2})$/);
  return match ? { city: match[1].trim(), state: match[2].toUpperCase() } : null;
});

/** Typed money: "1.500,50", "1500.50" and "R$ 1.500" are read; empty or unreadable text is null. */
export const parseMoney = (value: string) => {
  const clean = value.replace(/r\$|\s/gi, '');
  if (/^(?:\d{1,3}(?:\.\d{3})+|\d+)(?:,\d{0,2})?$/.test(clean)) return Number(clean.replaceAll('.', '').replace(',', '.'));
  return /^\d+\.\d{1,2}$/.test(clean) ? Number(clean) : null;
};

/** True when something was typed that is not a value, so a form can say so instead of dropping it. */
export const isUnreadableMoney = (value: string) => Boolean(value.trim()) && parseMoney(value) === null;

/** The plain "1500.5" form the APIs expect; unreadable text is returned as typed, to be rejected there. */
export const toPlainMoney = (value: string) => String(parseMoney(value) ?? value);

/** Revenue, MRR and anything measured in R$ is typed as money; the rest is a plain number. */
export const isMoneyEntry = (metric: string | null | undefined, unit: string | null | undefined) =>
  metric === 'revenue' || metric === 'mrr' || /R\$/i.test(unit ?? '');

export const formatMoneyField = (value: number | null) => value === null ? '' : value.toLocaleString('pt-BR', { maximumFractionDigits: 2 });
