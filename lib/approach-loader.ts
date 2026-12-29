import type { Prisma } from '@prisma/client';

import { getApproachEvents, legacyContactedNote, type ApproachEvent } from './approach-events';
import { prisma } from './db';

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
