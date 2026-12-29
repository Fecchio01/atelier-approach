import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

vi.unmock('@/lib/tenant');

import { prisma } from '../../lib/db';
import { takePaidSearch } from '../../lib/paid-search';
import { runAsOrganization } from '../../lib/tenant';

const COMPANIES = ['paid-a', 'paid-b'];
const take = (bucket: 'manual' | 'routine', organizationId = COMPANIES[0]) => runAsOrganization(organizationId, () => takePaidSearch(bucket));
const takeMany = async (times: number, bucket: 'manual' | 'routine' = 'manual') => {
  const results = await Promise.all(Array.from({ length: times }, () => take(bucket)));
  return results.filter(Boolean).length;
};
const clean = () => Promise.all(COMPANIES.map((organizationId) => runAsOrganization(organizationId, () => prisma.paidSearchUsage.deleteMany())));

beforeEach(async () => {
  await clean();
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(new Date('2026-12-29T09:00:00-03:00'));
});
afterEach(async () => { vi.useRealTimers(); vi.unstubAllEnvs(); await clean(); });

describe('paid searches per company per day', () => {
  test('twenty by default, even when asked all at once', async () => {
    expect(await takeMany(40)).toBe(20);
    expect(await take('manual')).toBe(false);
  });

  test('follows the configured number, ignoring a value that is not one', async () => {
    vi.stubEnv('PAID_SEARCH_DAILY_LIMIT', '3');
    expect(await takeMany(10)).toBe(3);
    await clean();
    vi.stubEnv('PAID_SEARCH_DAILY_LIMIT', 'muitas');
    expect(await takeMany(30)).toBe(20);
    await clean();
    vi.stubEnv('PAID_SEARCH_DAILY_LIMIT', '0');
    expect(await takeMany(3)).toBe(0);
  });

  test('searches typed by hand never take the daily routine its own lookups', async () => {
    await takeMany(40);
    expect(await takeMany(8, 'routine')).toBe(5);
  });

  test('each company has its own count, and it starts over at midnight in Brazil', async () => {
    await takeMany(20);
    expect(await take('manual', COMPANIES[1])).toBe(true);
    vi.setSystemTime(new Date('2026-12-29T23:59:00-03:00'));
    expect(await take('manual')).toBe(false);
    vi.setSystemTime(new Date('2026-12-30T00:01:00-03:00'));
    expect(await take('manual')).toBe(true);
  });
});
