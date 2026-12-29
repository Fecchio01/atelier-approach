import { beforeEach, expect, test, vi } from 'vitest';

vi.mock('../../lib/db', () => ({ prisma: { organization: { findMany: async () => ['a', 'b', 'c', 'd', 'e'].map((id) => ({ id })) } } }));

import { forEachOrganization } from '../../lib/organizations';

beforeEach(() => { vi.spyOn(console, 'error').mockImplementation(() => {}); });

test('a company that fails or never answers does not hold back the others', async () => {
  const results = await forEachOrganization((id) => {
    if (id === 'a') return new Promise<string>(() => {});
    if (id === 'b') return Promise.reject(new Error('down'));
    return Promise.resolve(id);
  }, { concurrency: 2, timeoutMs: 50 });
  expect(results).toEqual(['c', 'd', 'e']);
});

test('no more companies than the limit run at once', async () => {
  let running = 0;
  let most = 0;
  await forEachOrganization(async () => {
    most = Math.max(most, running += 1);
    await new Promise((resolve) => setTimeout(resolve, 5));
    running -= 1;
  }, { concurrency: 3 });
  expect(most).toBe(3);
});
