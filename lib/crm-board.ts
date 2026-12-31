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

// What a card says about a company, without its history.
const cardSelect = {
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
  followUps: {
    where: { state: 'PENDING' },
    orderBy: { createdAt: 'desc' },
    take: 1,
    select: { returnStage: true, dueDate: true, ownerId: true }
  },
  // What the cards show. Prisma loads each relation once for the whole list, not once per company.
  crmTasks: { where: { state: 'PENDING' }, orderBy: { dueDate: 'asc' }, take: 1, select: { title: true, dueDate: true, assigneeId: true } },
  // Only tells whether the closed sale summed a monthly service from the catalogue.
  saleEvents: {
    where: { reversedAt: null },
    orderBy: [{ occurredAt: 'desc' }, { id: 'desc' }],
    take: 1,
    select: { lineItems: { where: { billingType: 'MONTHLY' }, take: 1, select: { id: true } } }
  },
  proposals: {
    orderBy: { updatedAt: 'desc' },
    take: 1,
    select: { versions: { orderBy: { version: 'desc' }, take: 1, select: { saleValue: true, mrr: true } } }
  }
} satisfies Prisma.LeadSelect;

type CardLead = Prisma.LeadGetPayload<{ select: typeof cardSelect }>;

async function asCards<T extends CardLead>(database: Prisma.TransactionClient | typeof prisma, leads: T[]) {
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
      cardValue: lead.stage === 'WON'
        ? { saleValue: lead.saleValue, mrr: lead.mrr, holdsMonthly: Boolean(lead.saleEvents?.[0]?.lineItems.length) }
        : lead.proposals?.[0]?.versions[0] ? { ...lead.proposals[0].versions[0], holdsMonthly: true } : null
    };
  });
}

export async function getCrmBoardLeads(database: Prisma.TransactionClient | typeof prisma = prisma) {
  const leads = await database.lead.findMany({
    select: { ...cardSelect, activities: { orderBy: { createdAt: 'desc' }, take: 1 } },
    orderBy: { id: 'desc' }
  });
  return asCards(database, leads);
}

/** The same cards in the same order, leaving every history in the database: for the spreadsheet. */
export async function getCrmExportLeads() {
  return asCards(prisma, await prisma.lead.findMany({ select: cardSelect, orderBy: { id: 'desc' } }));
}
