// Pure on purpose: the trend chart in the browser reaches this file. Database reads live in approach-loader.
import type { ActivityType, Channel, LeadStage } from '@prisma/client';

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
export const legacyContactedNote = 'Etapa alterada para CONTACTED.';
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

/** Stage entries of one company; records older than StageHistory only left the system note. */
export function getStageEvents<T extends { actorId: string; toStage: LeadStage }>(
  activities: { actorId: string; type?: ActivityType; createdAt: Date; note?: string }[],
  stageHistory: T[] = []
): (T | { actorId: string; toStage: LeadStage; createdAt: Date })[] {
  if (stageHistory.length) return stageHistory;
  return activities.flatMap((activity) => {
    if (activity.type && activity.type !== 'STAGE_CHANGE') return [];
    // Untyped legacy records are accepted only with the system's exact transition note.
    const match = activity.note?.match(/^Etapa alterada para (INTEREST|IN_CONVERSATION|QUALIFIED|PROPOSAL|MEETING|FOLLOW_UP)\.$/);
    return match ? [{ actorId: activity.actorId, toStage: match[1] as LeadStage, createdAt: activity.createdAt }] : [];
  });
}
