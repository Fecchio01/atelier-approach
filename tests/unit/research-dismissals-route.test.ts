import { beforeEach, describe, expect, test, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ user: vi.fn(), upsert: vi.fn() }));

vi.mock('../../lib/auth', () => ({ getCurrentUser: mocks.user }));
vi.mock('../../lib/db', () => ({ prisma: { researchDismissal: { upsert: mocks.upsert } } }));

import { POST } from '../../app/api/research/dismissals/route';

const request = (body: string) => new Request('http://localhost/api/research/dismissals', {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body
});

describe('research dismissal route', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.user.mockResolvedValue({ id: 'member-1' });
    mocks.upsert.mockResolvedValue({ id: 'dismissal-1' });
  });

  test('requires authentication', async () => {
    mocks.user.mockResolvedValue(null);

    const response = await POST(request(JSON.stringify({ osmId: 'overture/abc' })));

    expect(response.status).toBe(401);
    expect(mocks.upsert).not.toHaveBeenCalled();
  });

  test.each([
    ['malformed JSON', '{'],
    ['non-object body', JSON.stringify(null)],
    ['missing ID', JSON.stringify({})],
    ['non-string ID', JSON.stringify({ osmId: 123 })],
    ['unknown source', JSON.stringify({ osmId: 'other/abc' })],
    ['ID without source', JSON.stringify({ osmId: 'abc' })],
    ['empty provider ID', JSON.stringify({ osmId: 'overture/' })],
    ['blank provider ID', JSON.stringify({ osmId: 'fsq/   ' })],
    ['non-numeric OpenStreetMap ID', JSON.stringify({ osmId: 'node/abc' })],
    ['empty manual ID', JSON.stringify({ osmId: 'manual:' })],
    ['provider ID over 200 characters', JSON.stringify({ osmId: `overture/${'a'.repeat(201)}` })]
  ])('rejects %s', async (_label, body) => {
    const response = await POST(request(body));

    expect(response.status).toBe(400);
    expect(mocks.upsert).not.toHaveBeenCalled();
  });

  test.each([
    'overture/08f2a1-abc', 'fsq/4b5e1c2ef964a520', 'apify/ChIJN1t_tDeuEmsRUsoyG83frY4',
    'node/123', 'way/456', 'relation/789', 'manual:3f2b9c1e-8d4a-4c2b-9a1f-5e6d7c8b9a0f'
  ])('dismisses a result identified as %s', async (osmId) => {
    const response = await POST(request(JSON.stringify({ osmId })));

    expect(response.status).toBe(204);
    expect(mocks.upsert).toHaveBeenCalledWith({
      where: { ownerId_osmId: { ownerId: 'member-1', osmId } },
      create: { ownerId: 'member-1', osmId },
      update: {}
    });
  });

  test('keeps what identifies the company in another source', async () => {
    const identity = { name: 'Barbearia do Porto', phone: '(21) 98000-1000', address: 'Rua das Flores, 100' };
    await POST(request(JSON.stringify({ osmId: 'fsq/abc', ...identity, category: 'x' })));
    expect(mocks.upsert).toHaveBeenCalledWith({
      where: { ownerId_osmId: { ownerId: 'member-1', osmId: 'fsq/abc' } },
      create: { ownerId: 'member-1', osmId: 'fsq/abc', ...identity },
      update: identity
    });
  });

  test('uses the authenticated owner and ignores an owner supplied in JSON', async () => {
    const response = await POST(request(JSON.stringify({ osmId: 'overture/abc', ownerId: 'attacker' })));

    expect(response.status).toBe(204);
    expect(await response.text()).toBe('');
    expect(mocks.upsert).toHaveBeenCalledWith({
      where: { ownerId_osmId: { ownerId: 'member-1', osmId: 'overture/abc' } },
      create: { ownerId: 'member-1', osmId: 'overture/abc' },
      update: {}
    });
  });

  test('repeated valid requests are idempotent for the authenticated owner', async () => {
    const body = JSON.stringify({ osmId: 'overture/abc' });

    expect((await POST(request(body))).status).toBe(204);
    expect((await POST(request(body))).status).toBe(204);
    expect(mocks.upsert).toHaveBeenCalledTimes(2);
    expect(mocks.upsert.mock.calls[0]).toEqual(mocks.upsert.mock.calls[1]);
  });
});
