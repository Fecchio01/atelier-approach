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

const pairingWindowMs = 2 * 60 * 1000;

/**
 * Return explicit approach events plus legacy funnel transitions that predate
 * CONTACT activity logging. A matching CONTACT wins, so the same action is
 * never counted twice. Returning from a follow-up is not a new approach.
 */
export function getApproachEvents(
  activities: ApproachActivity[],
  stageHistory: ApproachStageEvent[] = []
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

  return [...recorded, ...legacyTransitions].map(({ actorId, createdAt }) => ({ actorId, createdAt }));
}
