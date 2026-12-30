import { beforeEach, expect, test, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ user: { id: 'sites-ana' } }));
vi.mock('../../lib/auth', () => ({ getCurrentUser: async () => mocks.user }));

import { POST } from '../../app/api/search/contacts/route';
import { prisma } from '../../lib/db';

const read = () => POST(new Request('http://localhost/api/search/contacts', { method: 'POST', body: JSON.stringify({ businesses: [] }) }));

beforeEach(async () => { await prisma.attemptLimit.deleteMany(); });

test('reading sites has a limit per person', async () => {
  for (let index = 0; index < 60; index += 1) expect((await read()).status).toBe(200);
  expect((await read()).status).toBe(429);
  mocks.user = { id: 'sites-bia' };
  expect((await read()).status).toBe(200);
});
