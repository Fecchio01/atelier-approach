export type CardNextAction = { label: string; at: Date; ownerId: string | null; /** It already happened: never shown as late. */ done?: boolean };

type ActionSource = {
  stage: string;
  meetingAt: Date | null;
  postFollowUpAt: Date | null;
  followUps: { dueDate: Date; ownerId?: string | null }[];
  crmTasks?: { title: string; dueDate: Date; assigneeId: string }[];
};

/** The earliest thing still to do with a company, and who answers for it. */
export function cardNextAction({ stage, meetingAt, postFollowUpAt, followUps, crmTasks = [] }: ActionSource): CardNextAction | null {
  const actions: CardNextAction[] = [
    ...crmTasks.map((task) => ({ label: task.title, at: task.dueDate, ownerId: task.assigneeId })),
    ...followUps.map((followUp) => ({ label: 'Retorno', at: followUp.dueDate, ownerId: followUp.ownerId ?? null })),
    ...(stage === 'MEETING' && meetingAt ? [{ label: 'Reunião', at: meetingAt, ownerId: null }] : [])
  ].sort((first, second) => first.at.getTime() - second.at.getTime());
  if (actions.length) return actions[0];
  // A finished return with nothing new still dates the company, for the sorting and the filters.
  return postFollowUpAt ? { label: 'Retorno feito', at: postFollowUpAt, ownerId: null, done: true } : null;
}

const millisecondsPerDay = 24 * 60 * 60 * 1000;

export function daysInStage(enteredAt: string, now: number) {
  const elapsed = Math.floor((now - Date.parse(enteredAt)) / millisecondsPerDay);
  return Number.isFinite(elapsed) && elapsed > 0 ? elapsed : 0;
}

export function daysInStageLabel(enteredAt: string, now: number) {
  const days = daysInStage(enteredAt, now);
  return days === 0 ? 'Entrou hoje' : `${days} ${days === 1 ? 'dia' : 'dias'} na etapa`;
}

function money(value: number) {
  const digits = Number.isInteger(value) ? 0 : 2;
  return new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', minimumFractionDigits: digits, maximumFractionDigits: digits })
    .format(value).replace(/\u00a0/g, ' ');
}

/** `holdsMonthly`: the total was summed by the system, so it holds the first month of the monthly services. */
export type CardValue = { saleValue: string | null; mrr: string | null; holdsMonthly?: boolean };

export function formatCardValue(value: CardValue | null | undefined) {
  const total = Number(value?.saleValue ?? 0);
  const monthly = Number(value?.mrr ?? 0);
  const once = value?.holdsMonthly && total >= monthly ? Math.round((total - monthly) * 100) / 100 : total;
  const parts = [
    once > 0 ? money(once) : null,
    monthly > 0 ? `${money(monthly)}/mês` : null
  ].filter(Boolean);
  return parts.length ? parts.join(' + ') : null;
}
