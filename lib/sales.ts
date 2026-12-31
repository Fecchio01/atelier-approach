import { prisma } from './db';

export type Sale = { id: string; name: string | null; saleValue: number; mrr: number; occurredAt: Date };

const clientsWithoutSale = { stage: 'WON' as const, saleEvents: { none: { reversedAt: null } } };

/** The monthly value of every sale up to a moment, summed by the database. */
export async function sumSalesMrr(before: Date): Promise<number> {
  const [events, clients] = await Promise.all([
    prisma.saleEvent.aggregate({ where: { occurredAt: { lt: before }, reversedAt: null }, _sum: { mrr: true } }),
    prisma.lead.aggregate({ where: { ...clientsWithoutSale, wonAt: { lt: before } }, _sum: { mrr: true } })
  ]);
  return (Math.round(Number(events._sum.mrr ?? 0) * 100) + Math.round(Number(clients._sum.mrr ?? 0) * 100)) / 100;
}

/**
 * Sales up to a moment, newest first: the recorded ones plus the clients registered with a "client
 * since" date, which have no sale event but must show the same values as the client list.
 */
export async function listSales(before: Date, from?: Date): Promise<Sale[]> {
  const range = { lt: before, ...(from ? { gte: from } : {}) };
  const [events, clients] = await Promise.all([
    prisma.saleEvent.findMany({
      where: { occurredAt: range, reversedAt: null },
      select: { id: true, saleValue: true, mrr: true, occurredAt: true, lead: { select: { name: true } } }
    }),
    prisma.lead.findMany({
      where: { ...clientsWithoutSale, wonAt: range },
      select: { id: true, name: true, saleValue: true, mrr: true, wonAt: true }
    })
  ]);
  return [
    ...events.map((event) => ({ id: event.id, name: event.lead.name, saleValue: Number(event.saleValue), mrr: Number(event.mrr), occurredAt: event.occurredAt })),
    ...clients.map((client) => ({ id: client.id, name: client.name, saleValue: Number(client.saleValue ?? 0), mrr: Number(client.mrr ?? 0), occurredAt: client.wonAt! }))
  ].sort((first, second) => second.occurredAt.getTime() - first.occurredAt.getTime());
}
