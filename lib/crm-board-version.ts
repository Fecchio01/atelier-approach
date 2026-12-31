import type { Prisma } from '@prisma/client';

import { prisma } from './db';

export async function getCrmBoardVersion(database: Prisma.TransactionClient | typeof prisma = prisma) {
  const [leads, history, activities] = await Promise.all([
    // Every change of a company bumps its version, including those that write no history.
    database.lead.aggregate({ _count: { _all: true }, _sum: { version: true } }),
    database.stageHistory.aggregate({ _count: { _all: true }, _max: { createdAt: true } }),
    database.activity.aggregate({ _count: { _all: true }, _max: { createdAt: true } })
  ]);

  return `${leads._count._all}.${leads._sum.version ?? 0}:${history._count._all}:${history._max.createdAt?.toISOString() ?? 'empty'}:${activities._count._all}:${activities._max.createdAt?.toISOString() ?? 'empty'}`;
}
