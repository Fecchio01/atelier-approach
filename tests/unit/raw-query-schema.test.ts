import { afterAll, beforeAll, expect, test } from 'vitest';

import { listRecentDailyReports } from '@/lib/daily-reports';
import { unscopedPrisma } from '@/lib/db';
import { loadForecast } from '@/lib/forecast-data';
import { PRIMARY_ORGANIZATION_ID, runAsOrganization } from '@/lib/tenant';

/*
 * In production a pooler hands each statement any server connection, so the schema chosen when
 * Prisma connected may not be there. Raw queries have to name it themselves.
 */
beforeAll(async () => { await unscopedPrisma.$executeRaw`SET search_path TO public`; });
afterAll(() => unscopedPrisma.$disconnect());

test('raw queries find their tables on a connection without the schema', async () => {
  await runAsOrganization(PRIMARY_ORGANIZATION_ID, async () => {
    expect(await unscopedPrisma.$queryRaw`SHOW search_path`).toEqual([{ search_path: 'public' }]);
    await expect(listRecentDailyReports()).resolves.toBeInstanceOf(Array);
    await expect(loadForecast()).resolves.toHaveProperty('open');
  });
});
