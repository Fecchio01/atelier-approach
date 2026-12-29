import { beforeEach, describe, expect, test } from 'vitest';

import { clientSchema, registerClient } from '../../lib/clients';
import { prisma } from '../../lib/db';
import { listSales } from '../../lib/sales';

const until = new Date('2026-10-01T03:00:00.000Z');

describe('sales shown in Financeiro', () => {
  beforeEach(async () => {
    await prisma.saleEvent.deleteMany();
    await prisma.activity.deleteMany();
    await prisma.lead.deleteMany();
  });

  test('a client registered with a date counts with the same values Clientes shows', async () => {
    await registerClient(clientSchema.parse({ name: 'Padaria Sol', saleValue: 1500.5, mrr: 200, since: '2026-09-10' }), 'ana');
    await registerClient(clientSchema.parse({ name: 'Sem data', saleValue: 900 }), 'ana');

    expect(await listSales(until)).toEqual([expect.objectContaining({
      name: 'Padaria Sol', saleValue: 1500.5, mrr: 200, occurredAt: new Date('2026-09-10T15:00:00.000Z')
    })]);
  });

  test('a recorded sale is not counted again, and a reversed one stays out', async () => {
    const wonAt = new Date('2026-09-05T12:00:00.000Z');
    await prisma.lead.create({ data: {
      osmId: 'sale-recorded', name: 'Oficina', stage: 'WON', saleValue: 100, mrr: 0, wonAt, wonById: 'ana',
      saleEvents: { create: [
        { actorId: 'ana', occurredAt: wonAt, saleValue: 100, mrr: 0 },
        { actorId: 'ana', occurredAt: wonAt, saleValue: 70, mrr: 0, reversedAt: wonAt, reversedById: 'ana' }
      ] }
    } });

    expect((await listSales(until)).map((sale) => sale.saleValue)).toEqual([100]);
  });
});
