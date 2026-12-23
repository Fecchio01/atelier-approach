/** Chat commands that change when Darwin runs its daily routines, e.g. "feche o dia todos os dias às 20h". */
export type ScheduleCommand =
  | { target: 'DAILY_CLOSE'; hour: number | null }
  | { target: 'RESEARCH'; hour: number };

export function detectScheduleCommand(message: string): ScheduleCommand | null {
  const text = message.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLocaleLowerCase('pt-BR').replace(/\s+/g, ' ').trim();
  const closing = /\b(?:fech\w*|encerr\w*)\b.*\bdia\b|\bfechamento\b/.test(text);
  const research = !closing && /\b(?:pesquis\w*|prospec\w*|busca diaria)\b/.test(text);
  if (!closing && !research) return null;
  // Questions and conditionals never change settings.
  if (message.includes('?') || /\b(?:como|quando|que horas|por que|porque|talvez|sera que|posso|pode me dizer)\b/.test(text)) return null;

  if (closing && /\b(?:desativ\w*|deslig\w*|cancel\w*|nao feche|pare de fechar)\b/.test(text)) return { target: 'DAILY_CLOSE', hour: null };
  if (/\b(?:nao|nunca)\b/.test(text)) return null;
  // Require an explicit order, so "fechei o dia às 20h" is not treated as one.
  if (!/\b(?:feche|fecha|fechar|encerre|encerra|encerrar|pesquise|pesquisa|pesquisar|prospecte|prospectar|quero|preciso|mude|muda|mudar|altere|altera|alterar|coloque|coloca|programe|programa|agende|agenda|ajuste|ajusta|defina|define|configure|configura|passe|passa)\b/.test(text)) return null;

  const time = text.match(/\b(?:as|para|pras?|a partir das?)\s*(\d{1,2})(?:\s*(?:h|horas?|:00))?(?![\d:])(?:\s*da (manha|tarde|noite))?/)
    ?? text.match(/\b(\d{1,2})\s*(?:h(?!\d)|horas?\b|:00\b)(?:\s*da (manha|tarde|noite))?/);
  if (!time) return null;
  let hour = Number(time[1]);
  if ((time[2] === 'tarde' || time[2] === 'noite') && hour < 12) hour += 12;
  if (hour > 23) return null;
  if (closing) return hour === 0 ? { target: 'DAILY_CLOSE', hour: null } : { target: 'DAILY_CLOSE', hour };
  return { target: 'RESEARCH', hour };
}

export function formatHour(hour: number) {
  return `${String(hour).padStart(2, '0')}:00`;
}
