// Shared by the server and the "Como foi?" sheet in the browser.
export type ContactOutcome = 'REPLIED' | 'NO_REPLY' | 'CALL_LATER';

export const outcomeLabels: Record<ContactOutcome, string> = {
  REPLIED: 'Respondeu',
  NO_REPLY: 'Sem resposta',
  CALL_LATER: 'Ligar depois'
};

/** "ter., 18/08 às 9h", in São Paulo. */
export function dateTimeLabel(instant: Date) {
  const format = (options: Intl.DateTimeFormatOptions) => new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', ...options }).format(instant);
  const [hour, minute] = format({ hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).split(':');
  return `${format({ weekday: 'short', day: '2-digit', month: '2-digit' })} às ${Number(hour)}h${minute === '00' ? '' : minute}`;
}

export type ContactTarget =
  | { leadId: string }
  | { candidateId: string }
  | { business: { osmId: string; name: string; phone?: string | null; website?: string | null; instagram?: string | null; whatsapp?: string | null; address?: string | null; category?: string | null; latitude?: number | null; longitude?: number | null } };

/**
 * Put on any WhatsApp or `tel:` link: `<a href={…} {...contactProps(name, { leadId })}>`.
 * `ContactPrompt`, mounted once in the app shell, asks "Como foi?" when the person comes back.
 */
export function contactProps(name: string | null | undefined, target: ContactTarget) {
  return { 'data-contact': JSON.stringify({ name: name || 'Empresa', target }) };
}

/** Sent on `window` after an answer is saved or undone, so open screens reload their data. */
export const contactSavedEvent = 'arvello:contact-saved';
export type ContactSaved = { leadId: string; target: ContactTarget; undone: boolean };
