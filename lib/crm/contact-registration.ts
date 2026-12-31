import { ActivityType, CadenceStatus, Channel, CrmTaskState, CrmTaskType, FollowUpState, LeadStage, type CrmTask, type Prisma } from '@prisma/client';

import { cadencePolicy, getCadenceDueAt } from '@/lib/agents/specialists/follow-up';
import { normalizePublishedPhone, phoneToWhatsAppHref, toWhatsAppHref } from '@/lib/contact-links';
import { dateTimeLabel, outcomeLabels, type ContactOutcome } from '@/lib/contact-outcome';
import type { CrmActor } from '@/lib/crm/actor';
import { nextCadenceStep } from '@/lib/crm/cadence';
import { withCrmActivityActor } from '@/lib/crm/commands';
import { stageUndoLifetimeMs } from '@/lib/crm/stage-undo';
import { getStageLifecycleUpdate } from '@/lib/lead-lifecycle';
import { saveCandidateFeedback } from '@/lib/research/feedback';
import { addBusinessDays, addDays, saoPauloDay, saoPauloTime } from '@/lib/sao-paulo';
import { currentOrganizationId } from '@/lib/tenant';

type Tx = Prisma.TransactionClient;
type Business = {
  osmId: string; name: string; phone?: string | null; website?: string | null; instagram?: string | null; whatsapp?: string | null;
  address?: string | null; category?: string | null; latitude?: number | null; longitude?: number | null;
};
export type ContactInput = {
  requestId: string;
  channel: Channel;
  outcome: ContactOutcome;
  date?: string | null;
  time?: string | null;
  note?: string | null;
  target: { leadId: string } | { candidateId: string } | { business: Business };
};

export class ContactError extends Error {
  constructor(message: string, readonly status: number) {
    super(message);
  }
}

const notFound = () => new ContactError('Empresa não encontrada.', 404);
const changedSince = () => new ContactError('A empresa mudou depois desse registro, então nada foi desfeito.', 409);
// Stages in which an answer means the conversation has started.
const beforeConversation: LeadStage[] = ['NEW', 'CONTACTED', 'NO_RESPONSE'];

/** What a row looked like, to put it back later. */
const pick = <T extends object, K extends keyof T>(row: T, keys: readonly K[]) => Object.fromEntries(keys.map((key) => [key, row[key]])) as Pick<T, K>;
const leadFields = ['stage', 'stageEnteredAt', 'lastMeaningfulInteractionAt', 'postFollowUpAt', 'discardedAt', 'meetingAt'] as const;
const taskFields = ['dueDate', 'state', 'completedAt', 'completedById', 'updatedById'] as const;
const followUpFields = ['dueDate', 'state', 'completedAt', 'completedById'] as const;
const cadenceFields = ['status', 'attempt', 'activeTaskId', 'nextDueAt', 'lastActivityAt', 'pauseReason'] as const;

type Restore = { id: string; after: string; before: Record<string, unknown> };
type CandidateSnapshot = { id: string; before: Record<string, unknown>; feedback: Record<string, unknown> | null };
type Snapshot = {
  createdLead: boolean;
  version: number;
  lead: Record<string, unknown>;
  activityIds: string[];
  stageHistoryIds: string[];
  createdTaskId: string | null;
  tasks: Restore[];
  followUp: Restore | null;
  cadence: Restore | null;
  candidate: CandidateSnapshot | null;
};

/** Serialises everyone working on the same thing until the transaction ends. */
async function lock(tx: Tx, key: string) {
  await tx.$queryRaw`WITH held AS MATERIALIZED (SELECT pg_advisory_xact_lock(hashtextextended(${key}, 0))) SELECT TRUE AS locked FROM held`;
}

function returnDate(input: ContactInput, now: Date) {
  if (!input.date && input.outcome === 'REPLIED') return null;
  const today = saoPauloDay(now);
  const day = input.date ? new Date(`${input.date}T00:00:00Z`)
    : input.outcome === 'NO_REPLY' ? addBusinessDays(today, 2)
    : addDays(today, 1);
  const [hour, minute] = (input.time ?? '09:00').split(':').map(Number);
  const at = saoPauloTime(day, hour, minute);
  if (at <= now) throw new ContactError('Escolha uma data e hora no futuro.', 400);
  return at;
}

async function createLead(tx: Tx, actor: CrmActor, osmId: string, source: Omit<Business, 'osmId'>, now: Date) {
  const lead = await tx.lead.create({ data: {
    osmId,
    name: source.name,
    phone: normalizePublishedPhone(source.phone),
    website: source.website || null,
    instagram: source.instagram || null,
    whatsapp: toWhatsAppHref(source.whatsapp) ?? phoneToWhatsAppHref(source.phone),
    address: source.address || null,
    category: source.category || null,
    latitude: source.latitude ?? null,
    longitude: source.longitude ?? null,
    syncedAt: now,
    stage: 'CONTACTED',
    stageEnteredAt: now
  } });
  const entry = await tx.stageHistory.create({ data: { leadId: lead.id, actorId: actor.id, fromStage: 'NEW', toStage: 'CONTACTED', createdAt: now } });
  return { lead, entry };
}

async function leadByOsmId(tx: Tx, osmId: string) {
  return tx.lead.findUnique({ where: { organizationId_osmId: { organizationId: await currentOrganizationId(), osmId } } });
}

/** Finds the company in the funnel, adding it when the contact is the first thing that happens to it. */
async function resolveTarget(tx: Tx, actor: CrmActor, target: ContactInput['target'], now: Date) {
  const found = (leadId: string, candidate: CandidateSnapshot | null = null) => ({ leadId, createdLead: false, stageHistoryIds: [] as string[], candidate });
  const added = ({ lead, entry }: Awaited<ReturnType<typeof createLead>>, candidate: CandidateSnapshot | null = null) =>
    ({ leadId: lead.id, createdLead: true, stageHistoryIds: [entry.id], candidate });

  if ('leadId' in target) return found(target.leadId);
  if ('business' in target) {
    const { osmId, ...source } = target.business;
    await lock(tx, `contact-company:${await currentOrganizationId()}:${osmId}`);
    const existing = await leadByOsmId(tx, osmId);
    return existing ? found(existing.id) : added(await createLead(tx, actor, osmId, source, now));
  }

  await lock(tx, `contact-candidate:${target.candidateId}`);
  const candidate = await tx.prospectCandidate.findUnique({ where: { id: target.candidateId }, include: { feedback: true } });
  if (!candidate) throw notFound();
  if (candidate.status === 'REJECTED' || candidate.discardedAt) throw new ContactError('Essa empresa foi descartada da pesquisa.', 409);
  if (candidate.leadId) return found(candidate.leadId);
  if (candidate.status === 'REVIEW_IDENTITY') throw new ContactError('Confira a identidade da empresa na lista antes de registrar o contato.', 409);
  const snapshot: CandidateSnapshot = {
    id: candidate.id,
    before: { leadId: candidate.leadId, status: candidate.status },
    feedback: candidate.feedback && pick(candidate.feedback, ['outcome', 'reason', 'category', 'updatedById'])
  };
  const existing = await leadByOsmId(tx, candidate.externalId);
  const created = existing ? null : await createLead(tx, actor, candidate.externalId, candidate, now);
  const leadId = existing?.id ?? created!.lead.id;
  await tx.prospectCandidate.update({ where: { id: candidate.id }, data: { leadId, status: 'PROMOTED' } });
  await saveCandidateFeedback(tx, { candidateId: candidate.id, outcome: 'ACCEPTED', category: candidate.category, updatedById: actor.id });
  return created ? added(created, snapshot) : found(leadId, snapshot);
}

export async function registerContact(tx: Tx, actor: CrmActor, input: ContactInput) {
  const now = new Date();
  // A double tap sends the same request id; the second waits here and finds the first.
  await lock(tx, `contact:${input.requestId}`);
  const earlier = await tx.contactRegistration.findUnique({ where: { id: input.requestId } });
  if (earlier) {
    if (earlier.actorId !== actor.id || earlier.undoneAt) throw new ContactError('Esse contato já foi respondido.', 409);
    return { repeated: true, id: earlier.id, leadId: earlier.leadId, nextAt: earlier.nextAt?.toISOString() ?? null };
  }

  const nextAt = returnDate(input, now);
  const target = await resolveTarget(tx, actor, input.target, now);
  const leadId = target.leadId;
  await lock(tx, leadId);
  const lead = await tx.lead.findUnique({ where: { id: leadId } });
  if (!lead) throw notFound();
  if (lead.discardedAt || lead.stage === 'DISCARDED') throw new ContactError('Essa empresa está na lixeira do funil. Recupere-a antes de registrar o contato.', 409);

  const replied = input.outcome === 'REPLIED';
  const activityIds: string[] = [];
  const write = async (type: ActivityType, note: string, extra: { channel?: Channel; effectKey?: string } = {}) => {
    const activity = await tx.activity.create({ data: withCrmActivityActor(actor, { leadId, type, note, createdAt: now, ...extra }) });
    activityIds.push(activity.id);
  };
  const followUp = await tx.followUp.findFirst({ where: { leadId, state: FollowUpState.PENDING }, orderBy: { dueDate: 'asc' } });
  const enrollment = await tx.cadenceEnrollment.findUnique({ where: { leadId } });
  const cadence = enrollment && (enrollment.status === CadenceStatus.ACTIVE || enrollment.status === CadenceStatus.WAITING_HUMAN) ? enrollment : null;
  const step = cadence?.activeTaskId ? await tx.crmTask.findFirst({ where: { id: cadence.activeTaskId, state: CrmTaskState.PENDING } }) : null;
  const endOfToday = saoPauloTime(addDays(saoPauloDay(now), 1), 0);
  // The return that is waiting: one the system scheduled, or a call or message due by today.
  // What someone set by hand for a later day is left alone.
  const pendingReturn = await tx.crmTask.findFirst({
    where: { leadId, state: CrmTaskState.PENDING, OR: [
      { type: { in: [CrmTaskType.WHATSAPP, CrmTaskType.PHONE] }, dueDate: { lt: endOfToday } },
      { effectKey: { startsWith: 'contact-return:' } },
      { effectKey: { startsWith: 'cadence:' } }
    ] },
    orderBy: [{ dueDate: 'asc' }, { createdAt: 'asc' }]
  });
  const stepDone = step !== null && (replied || step.dueDate < endOfToday);

  const tasks: Restore[] = [];
  const changeTask = async (task: CrmTask, data: Prisma.CrmTaskUncheckedUpdateInput) => {
    const after = await tx.crmTask.update({ where: { id: task.id }, data: { ...data, updatedById: actor.id } });
    tasks.push({ id: task.id, after: after.updatedAt.toISOString(), before: pick(task, taskFields) });
  };
  const complete = { state: CrmTaskState.COMPLETED, completedAt: now, completedById: actor.id };

  // The return that was waiting moves to the new date; without one, it is done.
  let followUpRestore: Restore | null = null;
  let createdTaskId: string | null = null;
  let movedTaskId: string | null = null;
  const changeFollowUp = async (data: Prisma.FollowUpUncheckedUpdateInput) => {
    const after = await tx.followUp.update({ where: { id: followUp!.id }, data });
    followUpRestore = { id: after.id, after: after.updatedAt.toISOString(), before: pick(followUp!, followUpFields) };
  };
  const nextLabel = nextAt ? dateTimeLabel(nextAt) : '';
  const completeReturn = async () => {
    movedTaskId = pendingReturn!.id;
    await changeTask(pendingReturn!, complete);
    await write('CRM_TASK_COMPLETED', `Ação concluída: ${pendingReturn!.title}.`);
  };
  // An answer ends the follow-up even with a new date: finishing a follow-up sends the company
  // back to the stage it came from, so what comes next is a task.
  const movesFollowUp = Boolean(nextAt && followUp) && !(replied && lead.stage === 'FOLLOW_UP');
  if (movesFollowUp) {
    await changeFollowUp({ dueDate: nextAt! });
    await write('FOLLOW_UP_SCHEDULED', `Retorno marcado para ${nextLabel}.`);
    // One return only. The cadence step is settled below.
    if (pendingReturn && pendingReturn.id !== step?.id) await completeReturn();
  } else {
    if (followUp) {
      await changeFollowUp({ state: FollowUpState.COMPLETED, completedAt: now, completedById: actor.id });
      await write('FOLLOW_UP_COMPLETED', 'Follow-up concluído.');
    }
    if (nextAt && pendingReturn) {
      movedTaskId = pendingReturn.id;
      await changeTask(pendingReturn, { dueDate: nextAt });
      await write('CRM_TASK_UPDATED', `Retorno marcado para ${nextLabel}.`);
    } else if (nextAt) {
      const created = await tx.crmTask.create({ data: {
        leadId,
        title: `${input.channel === Channel.PHONE || input.outcome === 'CALL_LATER' ? 'Ligar para' : 'Retornar para'} ${lead.name ?? 'empresa'}`.slice(0, 160),
        type: input.channel === Channel.PHONE || input.outcome === 'CALL_LATER' ? CrmTaskType.PHONE : CrmTaskType.WHATSAPP,
        dueDate: nextAt, assigneeId: actor.id, createdById: actor.id, updatedById: actor.id,
        effectKey: `contact-return:${input.requestId}`
      } });
      createdTaskId = created.id;
      await write('CRM_TASK_CREATED', `Retorno marcado para ${nextLabel}.`);
    } else if (pendingReturn) {
      await completeReturn();
    }
  }
  // A cadence step this contact fulfilled cannot stay open beside the return.
  if (stepDone && step!.id !== movedTaskId) await changeTask(step!, complete);

  let cadenceRestore: Restore | null = null;
  if (cadence) {
    const data: Prisma.CadenceEnrollmentUpdateInput | null = replied
      ? { status: CadenceStatus.PAUSED, activeTaskId: null, pauseReason: 'Respondeu: revise a conversa antes de retomar.', lastActivityAt: now }
      : stepDone ? nextCadenceStep(cadence, now)
      : cadence.status === CadenceStatus.ACTIVE
        ? { lastActivityAt: now, nextDueAt: getCadenceDueAt(now, cadence.attempt ? cadencePolicy.nextBusinessDays : cadencePolicy.initialBusinessDays) }
        : null;
    if (data) {
      const after = await tx.cadenceEnrollment.update({ where: { id: cadence.id }, data });
      cadenceRestore = { id: cadence.id, after: after.updatedAt.toISOString(), before: pick(cadence, cadenceFields) };
    }
  }

  // Coming back from a follow-up returns to where the company was.
  const resumed = replied && lead.stage === 'FOLLOW_UP' ? followUp?.returnStage ?? 'IN_CONVERSATION' : lead.stage;
  const stage = replied && beforeConversation.includes(resumed) ? 'IN_CONVERSATION' : resumed;
  const stageHistoryIds = [...target.stageHistoryIds];
  await write('CONTACT', [`${outcomeLabels[input.outcome]}.`, input.note?.trim()].filter(Boolean).join(' '), { channel: input.channel, effectKey: `contact:${input.requestId}` });
  if (stage !== lead.stage) {
    // Strictly after the approach itself, so the move never reads as an earlier stay in Abordado.
    const entry = await tx.stageHistory.create({ data: { leadId, actorId: actor.id, fromStage: lead.stage, toStage: stage, createdAt: new Date(now.valueOf() + 1) } });
    stageHistoryIds.push(entry.id);
    await write('STAGE_CHANGE', `Etapa alterada para ${stage}.`);
  }
  const updated = await tx.lead.update({
    where: { id: leadId, version: lead.version },
    data: {
      ...(stage !== lead.stage ? { stage, ...getStageLifecycleUpdate(stage, now) } : {}),
      lastMeaningfulInteractionAt: now, postFollowUpAt: null, version: { increment: 1 }
    }
  });

  const snapshot: Snapshot = {
    createdLead: target.createdLead, version: updated.version, lead: pick(lead, leadFields), activityIds, stageHistoryIds,
    createdTaskId, tasks, followUp: followUpRestore, cadence: cadenceRestore, candidate: target.candidate
  };
  await tx.contactRegistration.create({ data: {
    id: input.requestId, leadId, actorId: actor.id, createdAt: now, nextAt,
    snapshot: JSON.parse(JSON.stringify(snapshot)) as Prisma.InputJsonValue
  } });
  return { repeated: false, id: input.requestId, leadId, nextAt: nextAt?.toISOString() ?? null };
}

/** Puts everything one answer changed back, unless someone has worked on the company since. */
export async function undoContact(tx: Tx, actor: CrmActor, id: string) {
  await lock(tx, `contact:${id}`);
  const registration = await tx.contactRegistration.findUnique({ where: { id } });
  if (!registration || registration.actorId !== actor.id) throw new ContactError('Esse registro já não existe.', 404);
  const { leadId } = registration;
  if (registration.undoneAt) return { leadId };
  // The database refuses to delete older history, so this ends first, with an answer people understand.
  if (Date.now() - registration.createdAt.valueOf() > stageUndoLifetimeMs) throw new ContactError('Já passou o tempo de desfazer esse registro.', 409);
  const snapshot = registration.snapshot as unknown as Snapshot;
  await lock(tx, leadId);

  const lead = await tx.lead.findUnique({ where: { id: leadId } });
  if (!lead || lead.version !== snapshot.version) throw changedSince();
  const since = await tx.activity.count({ where: { leadId, createdAt: { gte: registration.createdAt }, id: { notIn: snapshot.activityIds } } });
  const untouched = async (restore: Restore | null, find: (id: string) => Promise<{ updatedAt: Date } | null>) =>
    !restore || (await find(restore.id))?.updatedAt.toISOString() === restore.after;
  const createdTask = snapshot.createdTaskId ? await tx.crmTask.findUnique({ where: { id: snapshot.createdTaskId } }) : null;
  const checks = [
    since === 0,
    !snapshot.createdTaskId || (createdTask?.state === CrmTaskState.PENDING && createdTask.dueDate.valueOf() === registration.nextAt?.valueOf()),
    await untouched(snapshot.followUp, (row) => tx.followUp.findUnique({ where: { id: row } })),
    await untouched(snapshot.cadence, (row) => tx.cadenceEnrollment.findUnique({ where: { id: row } }))
  ];
  for (const task of snapshot.tasks) checks.push(await untouched(task, (row) => tx.crmTask.findUnique({ where: { id: row } })));
  if (snapshot.createdLead) checks.push(await tx.proposal.count({ where: { leadId } }) === 0, await tx.cadenceEnrollment.count({ where: { leadId } }) === 0);
  if (checks.includes(false)) throw changedSince();

  if (snapshot.candidate) {
    const { id: candidateId, before, feedback } = snapshot.candidate;
    await tx.prospectCandidate.update({ where: { id: candidateId }, data: before as Prisma.ProspectCandidateUncheckedUpdateInput });
    if (feedback) await tx.prospectCandidateFeedback.update({ where: { candidateId }, data: feedback });
    else await tx.prospectCandidateFeedback.deleteMany({ where: { candidateId } });
  }
  // The company was not in the funnel before this answer.
  if (snapshot.createdLead) {
    await tx.lead.delete({ where: { id: leadId } });
    return { leadId };
  }

  await tx.activity.deleteMany({ where: { leadId, id: { in: snapshot.activityIds } } });
  await tx.stageHistory.deleteMany({ where: { leadId, id: { in: snapshot.stageHistoryIds } } });
  if (snapshot.createdTaskId) await tx.crmTask.deleteMany({ where: { id: snapshot.createdTaskId } });
  for (const task of snapshot.tasks) await tx.crmTask.update({ where: { id: task.id }, data: task.before });
  if (snapshot.followUp) await tx.followUp.update({ where: { id: snapshot.followUp.id }, data: snapshot.followUp.before });
  if (snapshot.cadence) await tx.cadenceEnrollment.update({ where: { id: snapshot.cadence.id }, data: snapshot.cadence.before });
  // The version keeps counting, so a screen still showing the undone state cannot save over this.
  await tx.lead.update({ where: { id: leadId }, data: { ...snapshot.lead, version: { increment: 1 } } });
  await tx.contactRegistration.update({ where: { id }, data: { undoneAt: new Date() } });
  return { leadId };
}
