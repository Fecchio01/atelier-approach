import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

vi.unmock('@/lib/tenant');

import { prisma, unscopedPrisma } from '../../lib/db';
import { takePaidSearch } from '../../lib/paid-search';
import { runAsOrganization } from '../../lib/tenant';

const COMPANIES = ['paid-a', 'paid-b'];
const take = (bucket: 'manual' | 'routine', organizationId = COMPANIES[0]) => runAsOrganization(organizationId, () => takePaidSearch(bucket));
const takeMany = async (times: number, bucket: 'manual' | 'routine' = 'manual') => {
  const results = await Promise.all(Array.from({ length: times }, () => take(bucket)));
  return results.filter(Boolean).length;
};
const clean = () => unscopedPrisma.paidSearchUsage.deleteMany();
const company = (id: string, onboardedAt: Date | null) => unscopedPrisma.organization.upsert({
  where: { id }, create: { id, name: id, inviteToken: `${id}-invite`, onboardedAt }, update: { onboardedAt }
});

beforeEach(async () => {
  await clean();
  for (const id of COMPANIES) await company(id, new Date());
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

describe('paid searches by hand have a daily total for the whole system', () => {
  test('a hundred by default, however many companies ask', async () => {
    vi.stubEnv('PAID_SEARCH_DAILY_LIMIT', '80');
    const all = await Promise.all(Array.from({ length: 160 }, (_, index) => take('manual', COMPANIES[index % 2])));
    expect(all.filter(Boolean)).toHaveLength(100);
    // The routine is not part of this total.
    expect(await take('routine')).toBe(true);
  });

  test('follows the configured number, and zero turns paid searches by hand off', async () => {
    vi.stubEnv('PAID_SEARCH_TOTAL_DAILY_LIMIT', '2');
    expect([await take('manual'), await take('manual', COMPANIES[1]), await take('manual')]).toEqual([true, true, false]);
    await clean();
    vi.stubEnv('PAID_SEARCH_TOTAL_DAILY_LIMIT', '0');
    expect(await take('manual')).toBe(false);
    expect(await take('routine')).toBe(true);
  });

  test('a company still in its initial setup has none', async () => {
    await company(COMPANIES[0], null);
    expect(await take('manual')).toBe(false);
  });
});
