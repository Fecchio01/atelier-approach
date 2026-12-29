import type { Channel, Prisma } from '@prisma/client';

import { prisma } from './db';

type ApproachActivity = {
  actorId: string;
  type?: string;
  note?: string;
  channel?: Channel | null;
  createdAt: Date;
};

type ApproachStageEvent = {
  actorId: string;
  fromStage?: string | null;
  toStage: string;
  createdAt: Date;
};

type AcceptedCandidatePromotion = {
  outcome: string;
  actorId: string | null;
  updatedAt: Date;
  leadSyncedAt: Date | null;
};

export type ApproachEvent = { actorId: string; createdAt: Date; channel: Channel | null };

// Records written by one user action can be a few moments apart.
const pairingWindowMs = 2 * 60 * 1000;
const legacyContactedNote = 'Etapa alterada para CONTACTED.';
// A transition from one of these proves the company had already been in Abordado.
const approachedStages = ['CONTACTED', 'FOLLOW_UP'];

/**
 * The single counting rule: a company is one approach, at its first entry into
 * Abordado or its first contact registered outside the funnel. It reads old
 * rows that were written twice for the same action, so nothing needs rewriting.
 *
 * Pass the company's whole history: a partial one can mistake a later contact
 * for the first. Returns an empty list or one event.
 */
export function getApproachEvents(
  activities: ApproachActivity[],
  stageHistory: ApproachStageEvent[] = [],
  candidatePromotion?: AcceptedCandidatePromotion | null
): ApproachEvent[] {
  const contacts = activities.filter((activity) => activity.type === 'CONTACT' || !activity.type);
  const signals: { actorId: string; createdAt: Date; channel?: Channel | null }[] = [
    ...contacts,
    ...activities.filter((activity) => activity.type === 'STAGE_CHANGE' && activity.note === legacyContactedNote),
    ...stageHistory.filter((event) => event.toStage === 'CONTACTED' && !approachedStages.includes(event.fromStage ?? ''))
  ];

  // Older Darwin promotions saved accepted-candidate feedback and linked a
  // freshly synced lead, but did not yet write Activity/StageHistory. The
  // sync timestamp proves this feedback belongs to that promotion; existing
  // CRM leads accepted later are excluded.
  if (
    candidatePromotion?.outcome === 'ACCEPTED'
    && candidatePromotion.actorId
    && candidatePromotion.leadSyncedAt
    && Math.abs(candidatePromotion.leadSyncedAt.getTime() - candidatePromotion.updatedAt.getTime()) <= pairingWindowMs
  ) {
    signals.push({ actorId: candidatePromotion.actorId, createdAt: candidatePromotion.updatedAt });
  }

  if (signals.length === 0) return [];
  const first = signals.reduce((earliest, signal) => signal.createdAt < earliest.createdAt ? signal : earliest);
  const approachedBefore = stageHistory.some((event) =>
    approachedStages.includes(event.fromStage ?? '') && event.createdAt <= first.createdAt
  );
  if (approachedBefore) return [];

  const sameAction = contacts.filter((contact) =>
    contact.channel && contact.createdAt.getTime() - first.createdAt.getTime() <= pairingWindowMs
  );
  const detailed = sameAction.find((contact) => contact.channel !== 'OTHER') ?? sameAction[0];
  return [{ actorId: first.actorId, createdAt: first.createdAt, channel: first.channel ?? detailed?.channel ?? null }];
}

/**
 * Approaches that happened in a range, for every screen and summary. It reads
 * each company's whole history, so a later contact never counts as new.
 */
export async function loadApproaches(
  { from, to, until }: { from: Date; to: Date; until?: Date },
  database: Prisma.TransactionClient | typeof prisma = prisma
): Promise<(ApproachEvent & { leadId: string })[]> {
  const signal: Prisma.ActivityWhereInput = {
    OR: [{ type: 'CONTACT' }, { type: 'STAGE_CHANGE', note: legacyContactedNote }]
  };
  const createdAt = { gte: from, lt: to };
  const leads = await database.lead.findMany({
    where: { OR: [
      { activities: { some: { AND: [signal, { createdAt }] } } },
      { stageHistory: { some: { toStage: 'CONTACTED', createdAt } } },
      { prospectCandidate: { is: { feedback: { is: { outcome: 'ACCEPTED', updatedAt: createdAt } } } } }
    ] },
    select: {
      id: true,
      syncedAt: true,
      activities: { where: signal, select: { actorId: true, type: true, note: true, channel: true, createdAt: true } },
      stageHistory: {
        where: { OR: [{ toStage: 'CONTACTED' }, { fromStage: { in: ['CONTACTED', 'FOLLOW_UP'] } }] },
        select: { actorId: true, fromStage: true, toStage: true, createdAt: true }
      },
      prospectCandidate: { select: { feedback: { select: { outcome: true, updatedById: true, updatedAt: true } } } }
    }
  });

  return leads.flatMap((lead) => {
    const feedback = lead.prospectCandidate?.feedback;
    return getApproachEvents(
      lead.activities ?? [],
      lead.stageHistory ?? [],
      feedback ? { outcome: feedback.outcome, actorId: feedback.updatedById, updatedAt: feedback.updatedAt, leadSyncedAt: lead.syncedAt } : null
    )
      .filter((event) => event.createdAt >= from && event.createdAt < to && (!until || event.createdAt <= until))
      .map((event) => ({ ...event, leadId: lead.id }));
  });
}
