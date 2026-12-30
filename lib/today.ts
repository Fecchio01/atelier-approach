// The queue of "Hoje": who needs something, why, and in which order. Shared by the server and the browser.
import { normalizePublishedPhone, phoneToWhatsAppHref, toWhatsAppHref } from './contact-links';
import { getLifecycleReferenceAt } from './crm/lifecycle-policy';
import { addBusinessDays, addDays, saoPauloDay, saoPauloTime } from './sao-paulo';

/** A proposal or a conversation is stalled after this many days of silence: the Painel's own mark. */
export const stalledDays = 3;
export const clientSilenceDays = 30;

export type QueueLead = {
  id: string; name: string | null; phone: string | null; whatsapp: string | null; stage: string; version: number;
  stageEnteredAt: Date; lastMeaningfulInteractionAt: Date | null; postFollowUpAt: Date | null; meetingAt: Date | null;
  wonAt: Date | null; wonById: string | null;
};

export type QueueSources = {
  followUps: { id: string; dueDate: Date; ownerId: string; returnStage: string | null; note: string; lead: QueueLead }[];
  tasks: { id: string; title: string; priority: 'LOW' | 'NORMAL' | 'HIGH'; dueDate: Date; assigneeId: string; updatedAt: Date; effectKey?: string | null; lead: QueueLead }[];
  /** In Reunião, dated up to the end of today. */
  meetings: QueueLead[];
  /** Nothing scheduled and nobody talking. */
  stalled: QueueLead[];
  clients: QueueLead[];
};

export type ReasonKind = 'MEETING' | 'FOLLOW_UP' | 'TASK' | 'PROPOSAL' | 'STALLED' | 'CLIENT';

export type Reason = {
  kind: ReasonKind;
  /** The follow-up or task; for the others, the company. */
  id: string;
  /** Smaller is more urgent. */
  tier: number;
  title: string;
  /** What someone wrote: the task, the note of the return. */
  detail: string | null;
  /** Short name, for "também: ...". */
  summary: string;
  /** Empty means nobody in particular: it is the team's. */
  ownerId: string | null;
  /** ISO. When it is due, or since when it waits. */
  at: string;
  high?: boolean;
  /** A task that is the return marked in "Como foi?". */
  isReturn?: boolean;
  /** Version of a task, for the routes that refuse to overwrite. */
  updatedAt?: string;
};

export type QueueItem = {
  leadId: string;
  leadName: string;
  leadVersion: number;
  whatsappHref: string | null;
  phoneHref: string | null;
  reasons: Reason[];
};

export const queueSections = ['Reuniões de hoje', 'Atrasado', 'Para hoje', 'Sem andamento', 'Clientes'] as const;
/** By tier: today's meetings, late, today, meetings left open, proposals, stalled, clients. */
export const sectionOfTier = (tier: number) => queueSections[[0, 1, 2, 3, 3, 3, 4][tier]];

const daysBetween = (from: Date, to: Date) => Math.round((saoPauloDay(to).valueOf() - saoPauloDay(from).valueOf()) / 86_400_000);
const days = (amount: number) => `${amount} ${amount === 1 ? 'dia' : 'dias'}`;

function timeLabel(instant: Date) {
  const [hour, minute] = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(instant).split(':');
  return `${Number(hour)}h${minute === '00' ? '' : minute}`;
}

const shortDate = (instant: Date) => new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit' }).format(instant);

/** Late or due today, said the same way for returns and tasks. */
function dated(noun: 'Retorno' | 'Tarefa', due: Date, now: Date) {
  const late = daysBetween(due, now);
  return late > 0
    ? { tier: 1, title: `${noun} atrasad${noun === 'Tarefa' ? 'a' : 'o'} há ${days(late)}` }
    : { tier: 2, title: `${noun} hoje às ${timeLabel(due)}` };
}

const returnContext: Record<string, string> = { PROPOSAL: 'Proposta sem resposta', CONTACTED: 'Abordagem sem resposta' };
// Notes the system writes say nothing the title does not.
const automaticNotes = /^Retorno (agendado|reagendado)\b/;

function stalledReason(lead: QueueLead, now: Date): Reason {
  let reference = getLifecycleReferenceAt(lead.stageEnteredAt, lead.lastMeaningfulInteractionAt);
  if (lead.postFollowUpAt && lead.postFollowUpAt > reference) reference = lead.postFollowUpAt;
  const idle = days(daysBetween(reference, now));
  const base = { id: lead.id, detail: null, ownerId: null, at: reference.toISOString() };
  if (lead.stage === 'PROPOSAL') return { ...base, kind: 'PROPOSAL', tier: 4, title: `Proposta sem resposta há ${idle}`, summary: 'proposta sem resposta' };
  const title = lead.stage === 'MEETING' ? 'Reunião sem data marcada'
    : lead.postFollowUpAt ? `Sem contato desde o retorno há ${idle}`
    : lead.stage === 'QUALIFIED' ? `Qualificada sem próximo passo há ${idle}`
    : lead.stage === 'FOLLOW_UP' ? `Retorno sem data há ${idle}`
    : `Conversa parada há ${idle}`;
  return { ...base, kind: 'STALLED', tier: 5, title, summary: lead.stage === 'MEETING' ? 'reunião sem data' : 'conversa parada' };
}

function compareReasons(a: Reason, b: Reason) {
  return a.tier - b.tier || Number(b.high ?? false) - Number(a.high ?? false) || a.at.localeCompare(b.at);
}

const compareItems = (a: QueueItem, b: QueueItem) => compareReasons(a.reasons[0], b.reasons[0]) || a.leadName.localeCompare(b.leadName, 'pt-BR');

/** One line per company, the most urgent reason first. */
export function buildQueue(sources: QueueSources, now: Date): QueueItem[] {
  const items = new Map<string, QueueItem>();
  const add = (lead: QueueLead, reason: Reason) => {
    let item = items.get(lead.id);
    if (!item) {
      const phone = normalizePublishedPhone(lead.phone);
      item = {
        leadId: lead.id, leadName: lead.name?.trim() || 'Empresa sem nome', leadVersion: lead.version,
        whatsappHref: toWhatsAppHref(lead.whatsapp) ?? phoneToWhatsAppHref(lead.phone),
        phoneHref: phone ? `tel:${phone}` : null, reasons: []
      };
      items.set(lead.id, item);
    }
    item.reasons.push(reason);
  };

  for (const followUp of sources.followUps) {
    const { tier, title } = dated('Retorno', followUp.dueDate, now);
    const context = returnContext[followUp.returnStage ?? ''];
    const note = followUp.note.trim();
    add(followUp.lead, {
      kind: 'FOLLOW_UP', id: followUp.id, tier, title: context ? `${context} · ${title.toLowerCase()}` : title,
      detail: note && !automaticNotes.test(note) ? note : null, summary: 'retorno', ownerId: followUp.ownerId, at: followUp.dueDate.toISOString()
    });
  }
  for (const task of sources.tasks) {
    add(task.lead, {
      kind: 'TASK', id: task.id, ...dated('Tarefa', task.dueDate, now), detail: task.title, summary: 'tarefa', ownerId: task.assigneeId,
      at: task.dueDate.toISOString(), high: task.priority === 'HIGH', updatedAt: task.updatedAt.toISOString(),
      ...(task.effectKey?.startsWith('contact-return:') ? { isReturn: true } : {})
    });
  }
  for (const lead of sources.meetings) {
    const meetingAt = lead.meetingAt!;
    const today = daysBetween(meetingAt, now) === 0;
    const ahead = today && meetingAt > now;
    add(lead, {
      kind: 'MEETING', id: lead.id, tier: ahead ? 0 : 3,
      title: ahead ? `Reunião hoje às ${timeLabel(meetingAt)}`
        : today ? `Reunião de hoje às ${timeLabel(meetingAt)} sem resultado` : `Reunião de ${shortDate(meetingAt)} sem resultado`,
      detail: null, summary: 'reunião', ownerId: null, at: meetingAt.toISOString()
    });
  }
  for (const lead of sources.stalled) add(lead, stalledReason(lead, now));
  for (const lead of sources.clients) {
    const reference = getLifecycleReferenceAt(lead.wonAt ?? lead.stageEnteredAt, lead.lastMeaningfulInteractionAt);
    add(lead, {
      kind: 'CLIENT', id: lead.id, tier: 6, title: `Cliente sem contato há ${days(daysBetween(reference, now))}`,
      detail: null, summary: 'cliente sem contato', ownerId: lead.wonById, at: reference.toISOString()
    });
  }

  for (const item of items.values()) item.reasons.sort(compareReasons);
  return [...items.values()].sort(compareItems);
}

export const queueFilters = ['mine', 'team'] as const;
export type QueueFilter = (typeof queueFilters)[number];
/** Remembers the choice on the device; a cookie, so the server draws the right one. */
export const queueFilterCookie = 'arvello_today';

/**
 * "Minhas" keeps the companies where something is the person's own, and leads with it.
 * "Da equipe" is everything, including what nobody owns.
 */
export function filterQueue(items: QueueItem[], filter: QueueFilter, memberId: string) {
  if (filter === 'team') return items;
  return items.flatMap((item) => {
    const mine = item.reasons.filter((reason) => reason.ownerId === memberId);
    return mine.length ? [{ ...item, reasons: [...mine, ...item.reasons.filter((reason) => reason.ownerId !== memberId)] }] : [];
  }).sort(compareItems);
}

export const snoozeChoices = [
  { value: 'tomorrow', label: 'Amanhã' },
  { value: 'two-business-days', label: 'Em 2 dias úteis' },
  { value: 'next-week', label: 'Próxima semana' }
] as const;

/**
 * The new date, at the same São Paulo hour as before (9h without one). `option` is one of the
 * choices or a `YYYY-MM-DD` date; only a day after today counts.
 */
export function snoozeAt(option: string, now: Date, previous: Date | null) {
  const today = saoPauloDay(now);
  const day = option === 'tomorrow' ? addDays(today, 1)
    : option === 'two-business-days' ? addBusinessDays(today, 2)
    // Next Monday.
    : option === 'next-week' ? addDays(today, ((8 - today.getUTCDay()) % 7) || 7)
    : /^\d{4}-\d{2}-\d{2}$/.test(option) ? new Date(`${option}T00:00:00Z`) : null;
  if (!day || !(day > today)) return null;
  const [hour, minute] = previous
    ? new Intl.DateTimeFormat('en-GB', { timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit', hourCycle: 'h23' }).format(previous).split(':').map(Number)
    : [9, 0];
  return saoPauloTime(day, hour, minute);
}
