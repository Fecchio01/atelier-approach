export const parseList = (value: string) => value.split(/[,\n;]/).map((item) => item.trim()).filter(Boolean);

/** "Niterói - RJ" or "Niterói/RJ" per line; null marks a line that could not be read. */
export const parseCities = (value: string) => value.split('\n').map((line) => line.trim()).filter(Boolean).map((line) => {
  const match = line.match(/^(.+?)\s*[-/,]\s*([A-Za-z]{2})$/);
  return match ? { city: match[1].trim(), state: match[2].toUpperCase() } : null;
});

/** Brazilian money: "1.500,50" is 1500.5 and an empty field is "not informed". */
export const parseMoney = (value: string) => {
  const clean = value.replace(/[^\d,]/g, '').replace(',', '.');
  return clean ? Number(clean) : null;
};

export const formatMoneyField = (value: number | null) => value === null ? '' : value.toLocaleString('pt-BR', { maximumFractionDigits: 2 });
