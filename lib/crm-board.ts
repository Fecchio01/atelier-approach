import type { Prisma } from '@prisma/client';

import { cardNextAction } from './crm-card';
import { prisma } from './db';

export function getCrmBoardLeads(database: Prisma.TransactionClient | typeof prisma = prisma) {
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
  }).then((leads) => leads.map((lead) => {
    const nextAction = cardNextAction(lead);
    return {
      ...lead,
      followUpOriginStage: lead.followUps[0]?.returnStage ?? null,
      nextAction,
      nextActionAt: nextAction?.at ?? null,
      // A closed sale is worth what was sold; until then, what the latest proposal asks.
      cardValue: lead.stage === 'WON' ? { saleValue: lead.saleValue, mrr: lead.mrr } : lead.proposals?.[0]?.versions[0] ?? null
    };
  }));
}
