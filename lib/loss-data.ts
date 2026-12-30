import { prisma } from './db';
import { summarizeLosses, type Losses } from './losses';

/** Reads only the discards of the period and what took those companies out of the trash. */
export async function loadLosses(from: Date, to: Date): Promise<Losses> {
  const createdAt = { gte: from, lt: to };
  const discards = await prisma.activity.findMany({
    where: { type: 'DISCARDED', createdAt },
    select: { leadId: true, discardReason: true, discardNote: true, createdAt: true, lead: { select: { name: true } } }
  });
  const recoveries = discards.length ? await prisma.stageHistory.findMany({
    where: { fromStage: 'DISCARDED', toStage: { not: 'DISCARDED' }, createdAt, leadId: { in: [...new Set(discards.map((line) => line.leadId))] } },
    select: { leadId: true, createdAt: true }
  }) : [];
  return summarizeLosses(discards.map((line) => ({
    leadId: line.leadId, company: line.lead.name?.trim() || 'Empresa sem nome',
    reason: line.discardReason, note: line.discardNote, createdAt: line.createdAt
  })), recoveries);
}
