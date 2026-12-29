import type { Prisma } from '@prisma/client';

import { cardNextAction } from './crm-card';
import { prisma } from './db';
import { isDiscardReason, type Discard } from './discard-reasons';

/** The reason of each company still in the trash, from its latest discard. */
async function trashReasons(database: Prisma.TransactionClient | typeof prisma, ids: string[]) {
  const lines = ids.length ? await database.activity.findMany({
    where: { type: 'DISCARDED', leadId: { in: ids } },
    orderBy: { createdAt: 'desc' }, distinct: ['leadId'],
    select: { leadId: true, discardReason: true, discardNote: true }
  }) : [];
  return new Map(lines.map((line) => [line.leadId, isDiscardReason(line.discardReason) ? { reason: line.discardReason, note: line.discardNote } satisfies Discard : null]));
}

export async function getCrmBoardLeads(database: Prisma.TransactionClient | typeof prisma = prisma) {
  return database.lead.findMany({
    select: {
      id: true,
      name: true,
      phone: true,
      website: true,
      instagram: true,
      whatsapp: true,
      address: true,
      category: true,
      osmId: true,
      latitude: true,
      longitude: true,
      stage: true,
      version: true,
      stageEnteredAt: true,
      meetingAt: true,
      lastMeaningfulInteractionAt: true,
      postFollowUpAt: true,
      discardedAt: true,
      saleValue: true,
      mrr: true,
      wonAt: true,
      activities: { orderBy: { createdAt: 'desc' }, take: 1 },
      followUps: {
        where: { state: 'PENDING' },
        orderBy: { createdAt: 'desc' },
        take: 1,
        select: { returnStage: true, dueDate: true, ownerId: true }
      },
      // What the cards show. Prisma loads each relation once for the whole list, not once per company.
      crmTasks: { where: { state: 'PENDING' }, orderBy: { dueDate: 'asc' }, take: 1, select: { title: true, dueDate: true, assigneeId: true } },
      proposals: {
        orderBy: { updatedAt: 'desc' },
        take: 1,
        select: { versions: { orderBy: { version: 'desc' }, take: 1, select: { saleValue: true, mrr: true } } }
      }
    },
    orderBy: { id: 'desc' }
  }).then(async (leads) => {
    const reasons = await trashReasons(database, leads.filter((lead) => lead.stage === 'DISCARDED').map((lead) => lead.id));
    return leads.map((lead) => {
      const nextAction = cardNextAction(lead);
      return {
        ...lead,
        discard: reasons.get(lead.id) ?? null,
        followUpOriginStage: lead.followUps[0]?.returnStage ?? null,
        nextAction,
        nextActionAt: nextAction?.at ?? null,
        // A closed sale is worth what was sold; until then, what the latest proposal asks.
        cardValue: lead.stage === 'WON' ? { saleValue: lead.saleValue, mrr: lead.mrr } : lead.proposals?.[0]?.versions[0] ?? null
      };
    });
  });
}
