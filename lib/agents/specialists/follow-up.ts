import { activeAssigneeId } from '@/lib/crm/active-assignee';
import { CadenceStatus, Channel, CrmTaskPriority, CrmTaskState, CrmTaskType, MessagingDirection, MessagingStatus, ProposalVersionStatus, type Prisma } from '@prisma/client';

import { prisma } from '@/lib/db';
import { normalizeContact } from '@/lib/messaging/suppression';
import { addBusinessDays, saoPauloDay, saoPauloTime } from '@/lib/sao-paulo';

export const cadencePolicy = { version: 'assisted-follow-up-v1', initialBusinessDays: 2, nextBusinessDays: 3, maxAttempts: 2, timezone: 'America/Sao_Paulo', localHour: 10 } as const;

export function getCadenceDueAt(referenceAt: Date, businessDays: number) {
  if (!Number.isFinite(referenceAt.valueOf()) || !Number.isInteger(businessDays) || businessDays < 1 || businessDays > 30) throw new RangeError('Intervalo de cadência inválido.');
  return saoPauloTime(addBusinessDays(saoPauloDay(referenceAt), businessDays), cadencePolicy.localHour);
}

export function evaluateFollowUp(input: { stage: string; lastActivityAt: Date; lastMeaningfulInteractionAt: Date | null; hasNewReply: boolean; hasPendingAction: boolean; hasSuppression?: boolean; hasActiveProposal: boolean }) {
  if (input.stage === 'WON' || input.stage === 'DISCARDED') return { eligible: false, terminal: true, reason: 'Empresa encerrada ou descartada.' };
  if (input.hasNewReply) return { eligible: false, terminal: false, reason: 'Resposta recebida; equipe precisa revisar a conversa.' };
  if (input.hasActiveProposal || input.stage === 'PROPOSAL' || input.stage === 'MEETING') return { eligible: false, terminal: false, reason: 'Negociação ou reunião ativa; cadência pausada para revisão humana.' };
  if (input.lastMeaningfulInteractionAt && input.lastMeaningfulInteractionAt > input.lastActivityAt) return { eligible: false, terminal: false, reason: 'Interação mais recente que a cadência; reavalie a sequência.' };
  if (input.hasSuppression) return { eligible: false, terminal: false, reason: 'Contato suprimido; nenhuma ação foi gerada.' };
  // Someone already has something to do with this company: come back later instead of giving up.
  if (input.hasPendingAction) return { eligible: false, terminal: false, wait: true, reason: null };
  return { eligible: true, terminal: false, reason: null };
}

export async function processFollowUpCadences(now = new Date(), database = prisma) {
  const controls = await database.agentAutomationSettings.findUnique({ where: { id: 'team' } });
  if (controls?.paused) return { paused: true, checked: 0, tasksCreated: 0, stopped: 0 };
  const due = await database.cadenceEnrollment.findMany({ where: { status: CadenceStatus.ACTIVE, nextDueAt: { lte: now } }, orderBy: { nextDueAt: 'asc' }, take: 100 });
  let tasksCreated = 0;
  let stopped = 0;
  for (const row of due) {
    const result = await database.$transaction(async (tx) => {
      const enrollment = await tx.cadenceEnrollment.findUnique({ where: { id: row.id }, include: { lead: { include: { messages: { where: { direction: MessagingDirection.INBOUND, createdAt: { gt: row.lastActivityAt } }, take: 1 }, proposals: { include: { versions: { where: { status: ProposalVersionStatus.APPROVED }, take: 1 } } } } } } });
      if (!enrollment || enrollment.status !== CadenceStatus.ACTIVE || enrollment.nextDueAt > now) return 'SKIP' as const;
      const pendingTask = await tx.crmTask.findFirst({ where: { leadId: enrollment.leadId, state: CrmTaskState.PENDING }, select: { id: true } });
      const pendingFollowUp = await tx.followUp.findFirst({ where: { leadId: enrollment.leadId, state: 'PENDING' }, select: { id: true } });
      const hasSuppression = await tx.contactSuppression.findFirst({ where: { channel: enrollment.lead.whatsapp ? Channel.WHATSAPP : Channel.PHONE, normalizedContact: normalizeContact(enrollment.lead.whatsapp ?? enrollment.lead.phone ?? '') }, select: { id: true } });
      const decision = evaluateFollowUp({
        stage: enrollment.lead.stage,
        lastActivityAt: enrollment.lastActivityAt,
        lastMeaningfulInteractionAt: enrollment.lead.lastMeaningfulInteractionAt,
        hasNewReply: enrollment.lead.messages.length > 0,
        hasPendingAction: Boolean(pendingTask || pendingFollowUp),
        hasSuppression: Boolean(hasSuppression),
        hasActiveProposal: enrollment.lead.proposals.some((proposal) => proposal.versions.length > 0)
      });
      if ('wait' in decision) {
        await tx.cadenceEnrollment.update({ where: { id: enrollment.id }, data: { nextDueAt: getCadenceDueAt(now, 1) } });
        return 'SKIP' as const;
      }
      if (!decision.eligible) {
        await tx.cadenceEnrollment.update({ where: { id: enrollment.id }, data: { status: decision.terminal ? CadenceStatus.CANCELLED : CadenceStatus.PAUSED, pauseReason: decision.reason, activeTaskId: null } });
        return 'STOPPED' as const;
      }
      if (enrollment.attempt >= cadencePolicy.maxAttempts) {
        await tx.cadenceEnrollment.update({ where: { id: enrollment.id }, data: { status: CadenceStatus.COMPLETED, pauseReason: null } });
        return 'STOPPED' as const;
      }
      const reserved = await tx.cadenceEnrollment.updateMany({ where: { id: enrollment.id, status: CadenceStatus.ACTIVE, attempt: enrollment.attempt }, data: { status: CadenceStatus.WAITING_HUMAN } });
      if (reserved.count !== 1) return 'SKIP' as const;
      const attempt = enrollment.attempt + 1;
      const contactType = enrollment.lead.whatsapp ? CrmTaskType.WHATSAPP : enrollment.lead.phone ? CrmTaskType.PHONE : CrmTaskType.OTHER;
      const title = `Revisar follow-up #${attempt}: ${enrollment.lead.name ?? 'empresa'}`.slice(0, 160);
      const assigneeId = await activeAssigneeId(tx, enrollment.ownerId);
      const task = await tx.crmTask.create({ data: {
        leadId: enrollment.leadId, title, type: contactType,
      priority: CrmTaskPriority.NORMAL,
        dueDate: now, assigneeId, createdById: enrollment.ownerId, updatedById: enrollment.ownerId,
        // The time keeps the key unique when a restarted cadence counts from one again.
        effectKey: `cadence:${enrollment.id}:${now.getTime()}${attempt}`
      } });
      await tx.activity.create({ data: { leadId: enrollment.leadId, actorId: 'system:cadence', origin: 'SYSTEM', type: 'CRM_TASK_CREATED', note: `Ação de revisão de follow-up #${attempt} criada para a equipe.` } });
      await tx.cadenceEnrollment.update({ where: { id: enrollment.id }, data: { status: CadenceStatus.WAITING_HUMAN, attempt, activeTaskId: task.id, pauseReason: null } });
      return 'CREATED' as const;
    });
    if (result === 'CREATED') tasksCreated += 1;
    if (result === 'STOPPED') stopped += 1;
  }
  return { paused: false, checked: due.length, tasksCreated, stopped };
}
