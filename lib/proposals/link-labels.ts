/* What the company record says about a public address. Shared with the browser: no server code. */
const format = (instant: Date, options: Intl.DateTimeFormatOptions) =>
  new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', ...options }).format(instant);

/** "hoje às 14:32", "ontem às 09:05" or "em 03/01 às 14:32", in Brasília. */
export function whenLabel(value: string, now = new Date()) {
  const instant = new Date(value);
  const date = (of: Date) => format(of, { day: '2-digit', month: '2-digit', year: 'numeric' });
  const day = date(instant) === date(now) ? 'hoje'
    : date(instant) === date(new Date(now.getTime() - 864e5)) ? 'ontem'
      : `em ${format(instant, { day: '2-digit', month: '2-digit' })}`;
  return `${day} às ${format(instant, { hour: '2-digit', minute: '2-digit' })}`;
}

export function openedLabel({ openCount, lastOpenedAt }: { openCount: number; lastOpenedAt: string | null }, now = new Date()) {
  if (!lastOpenedAt) return 'Ainda não foi aberta';
  return `Aberta ${whenLabel(lastOpenedAt, now)}${openCount > 1 ? ` · ${openCount} vezes` : ''}`;
}
