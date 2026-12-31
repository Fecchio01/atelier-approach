import { ActivityType, Channel, FollowUpState, LeadStage, Prisma } from '@prisma/client';

import { getCurrentUser } from '../../../../lib/auth';
import { canManage, forbiddenMessage } from '../../../../lib/roles';
import { getFollowUpDelayDays } from '../../../../lib/commercial-settings';
import { prisma } from '../../../../lib/db';
import { getStageLifecycleUpdate, isPostFollowUpCooldownActive } from '../../../../lib/lead-lifecycle';
import { getFollowUpDueDate } from '../../../../lib/follow-up-scheduling';
import { parseMeetingAt } from '../../../../lib/meeting-scheduling';
import { priceInCents, summarizeServiceItems } from '../../../../lib/service-sales';
import { createHumanCrmActor } from '../../../../lib/crm/actor';
import { executeCrmCommand, withCrmActivityActor } from '../../../../lib/crm/commands';
import { discardNoteLimit, isDiscardReason } from '../../../../lib/discard-reasons';
import { signStageUndo, stageUndoLifetimeMs, type StageUndo } from '../../../../lib/crm/stage-undo';
import { eraseCompanies } from '../../../../lib/erase-companies';

type FollowUpAction = 'COMPLETE' | 'CANCEL' | 'RESCHEDULE';

type CrmUpdate = {
  stage?: unknown;
  expectedStage?: unknown;
  expectedStageEnteredAt?: unknown;
  expectedVersion?: unknown;
  followUpAt?: unknown;
  meetingAt?: unknown;
  followUpAction?: unknown;
  followUpId?: unknown;
  saleValue?: unknown;
  mrr?: unknown;
  serviceIds?: unknown;
  serviceItems?: unknown;
  activity?: { channel?: unknown; note?: unknown };
  discardReason?: unknown;
  discardNote?: unknown;
};

class StageConflictError extends Error {
  constructor(readonly currentStage: LeadStage, readonly currentStageEnteredAt: Date) {
    super('STAGE_CONFLICT');
  }
}

class LeadVersionConflictError extends Error {
  constructor(readonly currentVersion: number) {
    super('LEAD_VERSION_CONFLICT');
  }
}

function optionalText(value: unknown) {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function isNonNegativeMoney(value: unknown): value is number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0;
}

function parseDueDate(value: unknown) {
  if (value === undefined) return undefined;
  const dueDate = new Date(String(value));
  return Number.isNaN(dueDate.valueOf()) ? null : dueDate;
}

function isFollowUpAction(value: unknown): value is FollowUpAction {
  return value === 'COMPLETE' || value === 'CANCEL' || value === 'RESCHEDULE';
}

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return Response.json({ error: 'Não autorizado.' }, { status: 401 });

  const { id } = await params;
  const lead = await prisma.lead.findUnique({
    where: { id },
    include: {
      activities: { orderBy: { createdAt: 'desc' } },
      followUps: { orderBy: [{ state: 'asc' }, { dueDate: 'asc' }] }
    }
  });
  if (!lead) return Response.json({ error: 'Empresa não encontrada.' }, { status: 404 });

  const actorIds = [...new Set(lead.activities.map((activity) => activity.actorId))];
  const members = actorIds.length ? await prisma.memberProfile.findMany({
    where: { id: { in: actorIds } },
    select: { id: true, name: true }
  }) : [];
  const actorNames = new Map(members.map((member) => [member.id, member.name]));

  return Response.json({
    lead: {
      ...lead,
      saleValue: lead.saleValue?.toString() ?? null,
      mrr: lead.mrr?.toString() ?? null,
      meetingAt: lead.meetingAt?.toISOString() ?? null,
      activities: lead.activities.map((activity) => ({
        ...activity,
        actorName: actorNames.get(activity.actorId) ?? null,
        createdAt: activity.createdAt.toISOString()
      })),
      followUps: lead.followUps.map((followUp) => ({ ...followUp, dueDate: followUp.dueDate.toISOString() })),
      detailsLoaded: true
    }
  });
}

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return Response.json({ error: 'Não autorizado.' }, { status: 401 });
  const actor = createHumanCrmActor(user.id);

  let body: CrmUpdate;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: 'Dados do funil inválidos.' }, { status: 400 });
  }

  const hasStage = Object.prototype.hasOwnProperty.call(body, 'stage');
  const stage = typeof body.stage === 'string' && Object.values(LeadStage).includes(body.stage as LeadStage)
    // Retired: old records may still hold it, but nothing moves into it.
    && body.stage !== 'NEW'
    ? body.stage as LeadStage
    : undefined;
  if (hasStage && !stage) return Response.json({ error: 'Etapa inválida.' }, { status: 400 });

  const expectedStage = typeof body.expectedStage === 'string' && Object.values(LeadStage).includes(body.expectedStage as LeadStage)
    ? body.expectedStage as LeadStage : undefined;
  const expectedStageEnteredAt = typeof body.expectedStageEnteredAt === 'string'
    && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/.test(body.expectedStageEnteredAt)
    ? new Date(body.expectedStageEnteredAt) : undefined;
  const hasExpectedVersion = Object.prototype.hasOwnProperty.call(body, 'expectedVersion');
  const expectedVersion = typeof body.expectedVersion === 'number' && Number.isSafeInteger(body.expectedVersion)
    && body.expectedVersion >= 1 && body.expectedVersion <= 2_147_483_647
    ? body.expectedVersion : undefined;
  if (hasExpectedVersion && expectedVersion === undefined) {
    return Response.json({ error: 'A versão da empresa é inválida. Atualize a empresa e tente novamente.' }, { status: 400 });
  }
  if (hasStage && (!expectedStage || !expectedStageEnteredAt || Number.isNaN(expectedStageEnteredAt.valueOf())
    || expectedStageEnteredAt.toISOString() !== body.expectedStageEnteredAt)) {
    return Response.json({ error: 'Informe a etapa atual e a data de entrada válidas. Atualize a empresa e tente novamente.' }, { status: 400 });
  }

  const hasSaleValue = Object.prototype.hasOwnProperty.call(body, 'saleValue');
  const hasMrr = Object.prototype.hasOwnProperty.call(body, 'mrr');
  if ((hasSaleValue && !isNonNegativeMoney(body.saleValue)) || (hasMrr && !isNonNegativeMoney(body.mrr))) {
    return Response.json({ error: 'Valores monetários devem ser não negativos.' }, { status: 400 });
  }
  const hasFinancials = hasSaleValue || hasMrr;
  const hasServiceIds = Object.prototype.hasOwnProperty.call(body, 'serviceIds');
  const hasServiceItems = Object.prototype.hasOwnProperty.call(body, 'serviceItems');
  if (hasServiceIds && hasServiceItems) return Response.json({ error: 'Informe os serviços em apenas um formato.' }, { status: 400 });
  if (hasServiceIds && (!Array.isArray(body.serviceIds) || body.serviceIds.some((serviceId) => typeof serviceId !== 'string' || !serviceId.trim()))) {
    return Response.json({ error: 'Seleção de serviços inválida.' }, { status: 400 });
  }
  let serviceSelection: { id: string; price?: string }[] | undefined;
  if (hasServiceItems) {
    if (!Array.isArray(body.serviceItems)) return Response.json({ error: 'Seleção de serviços inválida.' }, { status: 400 });
    try {
      serviceSelection = body.serviceItems.map((item: unknown) => {
        if (!item || typeof item !== 'object' || Array.isArray(item)) throw new Error('invalid');
        const entry = item as Record<string, unknown>;
        if (typeof entry.id !== 'string' || !entry.id.trim()) throw new Error('invalid');
        if (entry.price === undefined) return { id: entry.id };
        return { id: entry.id, price: (priceInCents(entry.price) / 100).toFixed(2) };
      });
    } catch {
      return Response.json({ error: 'Um ou mais preços por venda são inválidos.' }, { status: 400 });
    }
  } else if (hasServiceIds) {
    serviceSelection = (body.serviceIds as string[]).map((id) => ({ id }));
  }
  const serviceIds = serviceSelection?.map(({ id }) => id);
  if (serviceIds && new Set(serviceIds).size !== serviceIds.length) {
    return Response.json({ error: 'Não selecione o mesmo serviço mais de uma vez.' }, { status: 400 });
  }
  if (serviceSelection?.length && hasFinancials) {
    return Response.json({ error: 'Informe os serviços ou os valores manuais, não os dois.' }, { status: 400 });
  }

  const followUpAction = body.followUpAction;
  if (followUpAction !== undefined && !isFollowUpAction(followUpAction)) {
    return Response.json({ error: 'Ação de follow-up inválida.' }, { status: 400 });
  }
  const followUpId = optionalText(body.followUpId);
  if (followUpAction && !followUpId) return Response.json({ error: 'Informe o follow-up a ser atualizado.' }, { status: 400 });

  const dueDate = parseDueDate(body.followUpAt);
  if (dueDate === null) return Response.json({ error: 'Data de retorno inválida.' }, { status: 400 });
  if (followUpAction === 'RESCHEDULE' && !dueDate) {
    return Response.json({ error: 'Informe a data e hora do retorno.' }, { status: 400 });
  }

  let meetingAt: Date | null | undefined;
  try {
    meetingAt = parseMeetingAt(body.meetingAt);
  } catch {
    return Response.json({ error: 'Data e hora da reunião inválidas.' }, { status: 400 });
  }
  const hasMeetingAt = Object.prototype.hasOwnProperty.call(body, 'meetingAt');

  const activityNote = optionalText(body.activity?.note);
  const activityChannel = typeof body.activity?.channel === 'string' && Object.values(Channel).includes(body.activity.channel as Channel)
    ? body.activity.channel as Channel
    : undefined;
  if (body.activity && (!activityNote || !activityChannel)) {
    return Response.json({ error: 'Informe canal e nota da atividade.' }, { status: 400 });
  }

  if (!stage && !followUpAction && !body.activity && !hasFinancials && !hasMeetingAt) {
    return Response.json({ error: 'Informe uma atualização para a empresa.' }, { status: 400 });
  }

  const discardNote = optionalText(body.discardNote);
  const discardReason = isDiscardReason(body.discardReason) ? body.discardReason : null;
  if (body.discardReason !== undefined && (!discardReason || stage !== 'DISCARDED' || (discardNote?.length ?? 0) > discardNoteLimit)) {
    return Response.json({ error: 'Motivo do descarte inválido.' }, { status: 400 });
  }

  const { id } = await params;
  // Only a plain stage change can be taken back; a sale or anything typed along with it cannot.
  const onlyStage = !followUpAction && !body.activity && !hasFinancials && !hasMeetingAt && !hasServiceIds && !hasServiceItems;
  let undo: StageUndo | undefined;
  const updatedLead = await executeCrmCommand(prisma, actor, async (tx, actor) => {
    const activityIds: string[] = [];
    const createdFollowUpIds: string[] = [];
    // Serialize changes to this lead so repeated wins and legacy backfills cannot
    // create two sale events from the same persisted state.
    await tx.$queryRaw`
      WITH lead_lock AS MATERIALIZED (
        SELECT pg_advisory_xact_lock(hashtextextended(${id}, 0))
      )
      SELECT TRUE AS locked FROM lead_lock
    `;
    const lead = await tx.lead.findUnique({ where: { id } });
    if (!lead) throw new Error('LEAD_NOT_FOUND');
    if (expectedVersion !== undefined && lead.version !== expectedVersion) {
      throw new LeadVersionConflictError(lead.version);
    }
    if (stage && (lead.stage !== expectedStage || lead.stageEnteredAt.valueOf() !== expectedStageEnteredAt!.valueOf())) {
      throw new StageConflictError(lead.stage, lead.stageEnteredAt);
    }
    if (stage === 'WON' && lead.stage === 'WON') throw new Error('ALREADY_WON');
    if (stage === 'FOLLOW_UP' && lead.stage === 'WON') throw new Error('WON_CANNOT_SCHEDULE_FOLLOW_UP');
    if (hasMeetingAt && (stage ?? lead.stage) !== 'MEETING') throw new Error('MEETING_DATE_REQUIRES_MEETING_STAGE');
    const now = new Date();
    if (stage === 'FOLLOW_UP' && stage !== lead.stage && isPostFollowUpCooldownActive(lead.postFollowUpAt, now)) {
      throw new Error('POST_FOLLOW_UP_COOLDOWN');
    }
    if (hasFinancials && stage !== 'WON' && (lead.stage !== 'WON' || stage)) throw new Error('FINANCIALS_REQUIRE_WON');
    let updated = lead;

    if (stage && stage !== lead.stage) {
      const leadData: Prisma.LeadUpdateManyMutationInput = { stage, ...getStageLifecycleUpdate(stage, now), version: { increment: 1 } };
      if (stage === 'MEETING') leadData.meetingAt = hasMeetingAt ? meetingAt ?? null : null;
      else if (lead.stage === 'MEETING') leadData.meetingAt = null;
      let selectedServices: { id: string; name: string; price: Prisma.Decimal; billingType: 'ONE_TIME' | 'MONTHLY' }[] = [];
      if (stage === 'WON') {
        if (serviceSelection?.length) {
          const selectedIds = serviceSelection.map(({ id }) => id);
          const catalogServices = await tx.serviceCatalogItem.findMany({ where: { id: { in: selectedIds }, isActive: true } });
          if (catalogServices.length !== serviceSelection.length) throw new Error('INVALID_SERVICE_SELECTION');
          selectedServices = serviceSelection.map((selected) => {
            const service = catalogServices.find(({ id: serviceId }) => serviceId === selected.id);
            if (!service) throw new Error('INVALID_SERVICE_SELECTION');
            return { ...service, price: selected.price === undefined ? service.price : new Prisma.Decimal(selected.price) };
          });
        }
        const summary = summarizeServiceItems(selectedServices.map(({ price, billingType }) => ({ price: price.toString(), billingType })));
        const saleValue = selectedServices.length
          ? summary.saleValue
          : hasSaleValue ? body.saleValue as number : 0;
        const mrr = selectedServices.length
          ? summary.mrr
          : hasMrr ? body.mrr as number : 0;
        leadData.saleValue = saleValue;
        leadData.mrr = mrr;
        leadData.wonAt = now;
        leadData.wonById = actor.id;
      } else if (lead.stage === 'WON') {
        leadData.saleValue = null;
        leadData.mrr = null;
        leadData.wonAt = null;
        leadData.wonById = null;
      }
      const undoable = onlyStage && stage !== 'WON' && lead.stage !== 'WON';
      const transition = await tx.lead.updateMany({
        where: { id, stage: expectedStage, stageEnteredAt: expectedStageEnteredAt, version: lead.version }, data: leadData
      });
      if (transition.count !== 1) {
        const current = await tx.lead.findUnique({ where: { id }, select: { stage: true, stageEnteredAt: true } });
        if (!current) throw new Error('LEAD_NOT_FOUND');
        throw new StageConflictError(current.stage, current.stageEnteredAt);
      }
      updated = await tx.lead.findUniqueOrThrow({ where: { id } });
      if (lead.stage === 'WON') {
        const activeSale = await tx.saleEvent.findFirst({
          where: { leadId: id, reversedAt: null },
          orderBy: [{ occurredAt: 'desc' }, { id: 'desc' }]
        });
        if (activeSale) {
          await tx.saleEvent.update({ where: { id: activeSale.id }, data: { reversedAt: now, reversedById: user.id } });
        }
      }
      const history = await tx.stageHistory.create({ data: { leadId: id, actorId: actor.id, fromStage: lead.stage, toStage: stage } });

      if (lead.stage === 'FOLLOW_UP' && stage !== 'FOLLOW_UP') {
        await tx.followUp.updateMany({
          where: { leadId: id, state: 'PENDING' },
          data: { state: 'CANCELLED', cancelledAt: now, cancelledById: actor.id }
        });
      }

      if (stage === 'WON') {
        await tx.saleEvent.create({ data: {
          leadId: id,
          actorId: actor.id,
          saleValue: leadData.saleValue as number,
          mrr: leadData.mrr as number,
          occurredAt: now,
          ...(selectedServices.length ? { lineItems: { create: selectedServices.map((service) => ({
            serviceId: service.id,
            serviceName: service.name,
            price: service.price,
            billingType: service.billingType
          })) } } : {})
        } });
        await tx.followUp.updateMany({
          where: { leadId: id, state: 'PENDING' },
          data: { state: 'CANCELLED', cancelledAt: now, cancelledById: actor.id }
        });
      }
      const type: ActivityType = stage === 'WON'
        ? 'SALE_WON'
        : lead.stage === 'WON'
          ? 'LEAD_REOPENED'
          : stage === 'DISCARDED'
            ? 'DISCARDED'
            : 'STAGE_CHANGE';
      const note = stage === 'DISCARDED'
        ? 'Lead descartado.'
        : stage === 'WON'
          ? 'Negócio fechado.'
          : lead.stage === 'WON'
            ? `Lead reaberto para ${stage}.`
            : `Etapa alterada para ${stage}.`;
      activityIds.push((await tx.activity.create({ data: { ...withCrmActivityActor(actor, { leadId: id, type, note }), ...(discardReason ? { discardReason, discardNote } : {}) } }))?.id);
      // A mudança para “Abordado” representa uma abordagem no funil. Quando
      // o usuário já registrou canal e nota nesta mesma atualização, esse
      // CONTACT detalhado abaixo é suficiente e evita contar duas vezes.
      if (stage === 'CONTACTED' && lead.stage !== 'CONTACTED' && !(activityNote && activityChannel)) {
        activityIds.push((await tx.activity.create({ data: withCrmActivityActor(actor, {
          leadId: id,
          type: 'CONTACT',
          channel: Channel.OTHER,
          note: 'Abordagem registrada ao mover a empresa para Abordado.'
        }) }))?.id);
      }
      if (lead.stage === 'WON' && stage !== 'WON') {
        await tx.activity.create({ data: withCrmActivityActor(actor, { leadId: id, type: 'SALE_REVERSED', note: `Negócio reaberto para ${stage}; venda revertida.` }) });
      }

      if (undoable && history?.id) {
        undo = {
          leadId: id, actorId: actor.id, version: 0, expiresAt: now.getTime() + stageUndoLifetimeMs,
          previous: {
            stage: lead.stage,
            stageEnteredAt: lead.stageEnteredAt.toISOString(),
            meetingAt: lead.meetingAt?.toISOString() ?? null,
            postFollowUpAt: lead.postFollowUpAt?.toISOString() ?? null,
            discardedAt: lead.discardedAt?.toISOString() ?? null
          },
          historyId: history.id, activityIds, createdFollowUpIds, cancelledFollowUpIds: []
        };
      }

    }

    if (hasMeetingAt && (!stage || stage === lead.stage)) {
      updated = await tx.lead.update({ where: { id, version: updated.version }, data: { meetingAt: meetingAt ?? null, version: { increment: 1 } } });
    }

    if (hasFinancials && lead.stage === 'WON' && !stage) {
      const sale = await tx.saleEvent.findFirst({ where: { leadId: id, reversedAt: null }, orderBy: [{ occurredAt: 'desc' }, { id: 'desc' }] });
      const previousSaleValue = Number(sale?.saleValue ?? lead.saleValue ?? 0);
      const previousMrr = Number(sale?.mrr ?? lead.mrr ?? 0);
      const saleValue = hasSaleValue ? body.saleValue as number : previousSaleValue;
      const mrr = hasMrr ? body.mrr as number : previousMrr;
      if (sale) {
        await tx.saleEvent.update({ where: { id: sale.id }, data: { saleValue, mrr } });
      } else if (lead.wonAt) {
        // A client registered without a date is not a sale of any period.
        await tx.saleEvent.create({ data: { leadId: id, actorId: lead.wonById ?? actor.id, occurredAt: lead.wonAt, saleValue, mrr } });
      }
      updated = await tx.lead.update({ where: { id, version: updated.version }, data: { saleValue, mrr, version: { increment: 1 } } });
      await tx.activity.create({ data: {
        ...withCrmActivityActor(actor, { leadId: id, type: 'SALE_FINANCIALS_UPDATED',
        note: `Valores da venda atualizados: venda de ${previousSaleValue} para ${saleValue}; MRR de ${previousMrr} para ${mrr}.`
        })
      } });
    }

    if (stage === 'FOLLOW_UP' && stage !== lead.stage && !followUpAction) {
      const delayDays = await getFollowUpDelayDays(tx);
      const scheduledDueDate = getFollowUpDueDate(now, delayDays);
      await tx.followUp.updateMany({
        where: { leadId: id, state: 'PENDING' },
        data: { state: 'CANCELLED', cancelledAt: now, cancelledById: actor.id }
      });
      createdFollowUpIds.push((await tx.followUp.create({ data: { leadId: id, dueDate: scheduledDueDate, ownerId: actor.id, returnStage: lead.stage, note: 'Retorno agendado pelo funil.' } }))?.id);
      activityIds.push((await tx.activity.create({ data: withCrmActivityActor(actor, { leadId: id, type: 'FOLLOW_UP_SCHEDULED', note: 'Follow-up agendado.' }) }))?.id);
    }

    if (followUpAction && followUpId) {
      const followUp = await tx.followUp.findFirst({ where: { id: followUpId, leadId: id } });
      if (!followUp) throw new Error('FOLLOW_UP_NOT_FOUND');
      // Mobile clients can retry after a slow connection even when the first
      // completion was committed. Treat that retry as success without writing
      // another activity or moving the lead a second time.
      if (followUpAction === 'COMPLETE' && followUp.state === FollowUpState.COMPLETED) {
        // No-op: `updated` already contains the current lead from this transaction.
      } else if (followUp.state !== FollowUpState.PENDING) {
        throw new Error('FOLLOW_UP_NOT_PENDING');
      } else if (followUpAction === 'COMPLETE') {
        await tx.followUp.update({ where: { id: followUpId }, data: { state: 'COMPLETED', completedAt: now, completedById: actor.id } });
        const returnStage = followUp.returnStage;
        const restoredStage = returnStage ?? lead.stage;
        updated = await tx.lead.update({
          where: { id, version: updated.version },
          data: {
            ...(returnStage ? { stage: returnStage } : {}),
            stageEnteredAt: now,
            postFollowUpAt: now,
            ...(returnStage === 'DISCARDED' ? { discardedAt: now } : returnStage ? { discardedAt: null } : {}),
            version: { increment: 1 }
          }
        });
        if (returnStage && restoredStage !== lead.stage) {
          await tx.stageHistory.create({ data: { leadId: id, actorId: actor.id, fromStage: lead.stage, toStage: returnStage } });
        }
        await tx.activity.create({ data: withCrmActivityActor(actor, { leadId: id, type: 'FOLLOW_UP_COMPLETED', note: 'Follow-up concluído.' }) });
      } else {
        await tx.followUp.update({ where: { id: followUpId }, data: { state: 'CANCELLED', cancelledAt: now, cancelledById: actor.id } });
        await tx.activity.create({ data: withCrmActivityActor(actor, { leadId: id, type: 'FOLLOW_UP_CANCELLED', note: followUpAction === 'RESCHEDULE' ? 'Follow-up reagendado.' : 'Follow-up cancelado.' }) });
        if (followUpAction === 'RESCHEDULE' && dueDate) {
          await tx.followUp.create({ data: { leadId: id, dueDate, ownerId: actor.id, returnStage: followUp.returnStage, note: 'Retorno reagendado pelo funil.' } });
          await tx.activity.create({ data: withCrmActivityActor(actor, { leadId: id, type: 'FOLLOW_UP_SCHEDULED', note: 'Novo follow-up agendado.' }) });
        }
      }
    }

    if (activityNote && activityChannel) {
      updated = await tx.lead.update({
        where: { id, version: updated.version },
        data: { lastMeaningfulInteractionAt: now, postFollowUpAt: null, version: { increment: 1 } }
      });
      await tx.activity.create({ data: withCrmActivityActor(actor, { leadId: id, type: 'CONTACT', channel: activityChannel, note: activityNote }) });
    }
    if (undo) {
      // Only the returns this move cancelled are brought back: they carry its own timestamp.
      undo.cancelledFollowUpIds = (await tx.followUp.findMany({
        where: { leadId: id, state: 'CANCELLED', cancelledAt: new Date(undo.expiresAt - stageUndoLifetimeMs), cancelledById: actor.id },
        select: { id: true }
      })).map((followUp) => followUp.id);
      undo.version = updated.version;
    }
    return updated;
  }).catch((error: unknown) => {
    if (error instanceof StageConflictError) return error;
    if (error instanceof LeadVersionConflictError) return error;
    if (error instanceof Error && ['LEAD_NOT_FOUND', 'ALREADY_WON', 'WON_CANNOT_SCHEDULE_FOLLOW_UP', 'FINANCIALS_REQUIRE_WON', 'INVALID_SERVICE_SELECTION', 'POST_FOLLOW_UP_COOLDOWN', 'MEETING_DATE_REQUIRES_MEETING_STAGE'].includes(error.message)) return error.message;
    if (error instanceof Error && error.message === 'FOLLOW_UP_NOT_FOUND') return null;
    if (error instanceof Error && error.message === 'FOLLOW_UP_NOT_PENDING') return false;
    throw error;
  });

  if (updatedLead instanceof StageConflictError) return Response.json({
    code: 'STAGE_CONFLICT', currentStage: updatedLead.currentStage,
    currentStageEnteredAt: updatedLead.currentStageEnteredAt.toISOString()
  }, { status: 409 });
  if (updatedLead instanceof LeadVersionConflictError) return Response.json({
    code: 'LEAD_VERSION_CONFLICT', currentVersion: updatedLead.currentVersion
  }, { status: 409 });
  if (updatedLead === 'LEAD_NOT_FOUND') return Response.json({ error: 'Empresa não encontrada.' }, { status: 404 });
  if (updatedLead === 'ALREADY_WON') return Response.json({ error: 'Esta empresa já está marcada como ganha. Reabra-a antes de registrar uma nova venda.' }, { status: 409 });
  if (updatedLead === 'WON_CANNOT_SCHEDULE_FOLLOW_UP') return Response.json({ error: 'Reabra o negócio antes de agendar um follow-up.' }, { status: 409 });
  if (updatedLead === 'FINANCIALS_REQUIRE_WON') return Response.json({ error: 'Os valores financeiros só podem ser alterados em um negócio ganho.' }, { status: 400 });
  if (updatedLead === 'INVALID_SERVICE_SELECTION') return Response.json({ error: 'Um ou mais serviços não existem ou estão arquivados. Nenhuma alteração foi salva.' }, { status: 400 });
  if (updatedLead === 'POST_FOLLOW_UP_COOLDOWN') return Response.json({ error: 'Aguarde o encerramento do prazo pós-follow-up antes de agendar outro retorno.' }, { status: 409 });
  if (updatedLead === 'MEETING_DATE_REQUIRES_MEETING_STAGE') return Response.json({ error: 'A data da reunião só pode ser informada quando a empresa estiver na etapa Reunião.' }, { status: 409 });
  if (updatedLead === null) return Response.json({ error: 'Retorno não encontrado para esta empresa.' }, { status: 404 });
  if (updatedLead === false) return Response.json({ error: 'Este follow-up já foi encerrado.' }, { status: 409 });
  return Response.json({ lead: updatedLead, ...(undo ? { undo: signStageUndo(undo) } : {}) });
}

export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return Response.json({ error: 'Não autorizado.' }, { status: 401 });
  if (!canManage(user)) return Response.json({ error: forbiddenMessage }, { status: 403 });

  const { id } = await params;
  if (await eraseCompanies({ id }) === 0) return Response.json({ error: 'Empresa não encontrada.' }, { status: 404 });

  return Response.json({ success: true });
}
