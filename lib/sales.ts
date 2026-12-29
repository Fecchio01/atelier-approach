import { prisma } from './db';

export type Sale = { id: string; name: string | null; saleValue: number; mrr: number; occurredAt: Date };

/**
 * Sales up to a moment, newest first: the recorded ones plus the clients registered with a "client
 * since" date, which have no sale event but must show the same values as the client list.
 */
export async function listSales(before: Date): Promise<Sale[]> {
  const [events, clients] = await Promise.all([
    prisma.saleEvent.findMany({
      where: { occurredAt: { lt: before }, reversedAt: null },
      select: { id: true, saleValue: true, mrr: true, occurredAt: true, lead: { select: { name: true } } }
    }),
    prisma.lead.findMany({
      where: { stage: 'WON', wonAt: { lt: before }, saleEvents: { none: { reversedAt: null } } },
      select: { id: true, name: true, saleValue: true, mrr: true, wonAt: true }
    })
  ]);
  return [
    ...events.map((event) => ({ id: event.id, name: event.lead.name, saleValue: Number(event.saleValue), mrr: Number(event.mrr), occurredAt: event.occurredAt })),
    ...clients.map((client) => ({ id: client.id, name: client.name, saleValue: Number(client.saleValue ?? 0), mrr: Number(client.mrr ?? 0), occurredAt: client.wonAt! }))
  ].sort((first, second) => second.occurredAt.getTime() - first.occurredAt.getTime());
}
