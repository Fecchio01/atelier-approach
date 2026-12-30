import type { Prisma } from '@prisma/client';

import { prisma } from './db';

/**
 * Erases companies for good, history included. What the losses of a period are summed from stays
 * behind: the reason and the dates, never the name, a contact or what someone wrote.
 */
export async function eraseCompanies(where: Prisma.LeadWhereInput) {
  return prisma.$transaction(async (tx) => {
    const discards = await tx.activity.findMany({ where: { type: 'DISCARDED', lead: where }, select: { leadId: true, discardReason: true, createdAt: true } });
    const recoveries = discards.length ? await tx.stageHistory.findMany({
      where: { fromStage: 'DISCARDED', toStage: { not: 'DISCARDED' }, leadId: { in: [...new Set(discards.map((line) => line.leadId))] } },
      select: { leadId: true, createdAt: true }, orderBy: { createdAt: 'asc' }
    }) : [];
    const erased = await tx.lead.deleteMany({ where });
    if (erased.count && discards.length) {
      await tx.lossRecord.createMany({ data: discards.map((line) => ({
        leadKey: line.leadId, reason: line.discardReason, createdAt: line.createdAt,
        recoveredAt: recoveries.find((back) => back.leadId === line.leadId && back.createdAt >= line.createdAt)?.createdAt ?? null
      })) });
    }
    return erased.count;
  });
}
