type ApproachActivity = {
  actorId: string;
  type?: string;
  note?: string;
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

const pairingWindowMs = 2 * 60 * 1000;

/**
 * Return explicit approach events plus legacy funnel transitions that predate
 * CONTACT activity logging. A matching CONTACT wins, so the same action is
 * never counted twice. Returning from a follow-up is not a new approach.
 */
export function getApproachEvents(
  activities: ApproachActivity[],
  stageHistory: ApproachStageEvent[] = [],
  candidatePromotion?: AcceptedCandidatePromotion | null
) {
  const explicit = activities.filter((activity) => activity.type === 'CONTACT' || !activity.type);
  const legacyStageChanges = activities.filter((activity) =>
    activity.type === 'STAGE_CHANGE' && activity.note === 'Etapa alterada para CONTACTED.'
  );
  const recorded = [...explicit, ...legacyStageChanges];
  const pairedActivityIndexes = new Set<number>();
  const legacyTransitions: ApproachStageEvent[] = [];

  for (const event of stageHistory) {
    if (event.toStage !== 'CONTACTED' || event.fromStage === 'CONTACTED' || event.fromStage === 'FOLLOW_UP') continue;

    let nearestIndex = -1;
    let nearestDistance = pairingWindowMs + 1;
    recorded.forEach((activity, index) => {
      if (pairedActivityIndexes.has(index)) return;
      const distance = Math.abs(activity.createdAt.getTime() - event.createdAt.getTime());
      if (distance < nearestDistance) {
        nearestIndex = index;
        nearestDistance = distance;
      }
    });

    if (nearestIndex >= 0 && nearestDistance <= pairingWindowMs) {
      pairedActivityIndexes.add(nearestIndex);
    } else {
      legacyTransitions.push(event);
    }
  }

  const events = [...recorded, ...legacyTransitions].map(({ actorId, createdAt }) => ({ actorId, createdAt }));

  // Older Darwin promotions saved accepted-candidate feedback and linked a
  // freshly synced lead, but did not yet write Activity/StageHistory. The
  // sync timestamp proves this feedback belongs to that promotion; existing
  // CRM leads accepted later are excluded, and current event records win.
  if (
    candidatePromotion?.outcome === 'ACCEPTED'
    && candidatePromotion.actorId
    && candidatePromotion.leadSyncedAt
    && Math.abs(candidatePromotion.leadSyncedAt.getTime() - candidatePromotion.updatedAt.getTime()) <= pairingWindowMs
    && !events.some((event) => Math.abs(event.createdAt.getTime() - candidatePromotion.updatedAt.getTime()) <= pairingWindowMs)
  ) {
    events.push({ actorId: candidatePromotion.actorId, createdAt: candidatePromotion.updatedAt });
  }

  return events;
}
