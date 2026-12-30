import { encode } from 'next-auth/jwt';
import { afterAll, beforeEach, describe, expect, test, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ user: null as null | { id: string }, jar: new Map<string, string>() }));
vi.mock('next/headers', () => ({
  headers: async () => new Headers(),
  cookies: async () => ({
    get: (name: string) => mocks.jar.has(name) ? { name, value: mocks.jar.get(name)! } : undefined,
    getAll: () => [...mocks.jar].map(([name, value]) => ({ name, value })),
    set: (name: string, value: string) => { mocks.jar.set(name, value); }
  })
}));
vi.mock('../../lib/auth', () => ({ getCurrentUser: async () => mocks.user }));

import { DELETE, GET, POST, PUT } from '../../app/api/notifications/route';
import { prisma } from '../../lib/db';

const keys = { p256dh: Buffer.alloc(65, 4).toString('base64url'), auth: Buffer.alloc(16, 1).toString('base64url') };
const subscription = (endpoint = 'https://fcm.googleapis.com/fcm/send/aparelho-1') => ({ endpoint, keys });
const send = (method: string, body: unknown) => new Request('http://localhost/api/notifications', { method, body: JSON.stringify(body) });
const rows = () => prisma.pushSubscription.findMany({ orderBy: { seenAt: 'asc' } });

beforeEach(async () => {
  vi.stubEnv('VAPID_PUBLIC_KEY', 'chave-publica-de-teste');
  vi.stubEnv('VAPID_PRIVATE_KEY', 'chave-privada-de-teste');
  vi.stubEnv('VAPID_SUBJECT', 'mailto:teste@atelier.test');
  mocks.jar.clear();
  await prisma.memberProfile.deleteMany();
  await prisma.memberProfile.create({ data: { id: 'no-seller', name: 'Pessoa', email: 'no-seller@atelier.test', role: 'SELLER', passwordStamp: 'marca-1' } });
  await prisma.memberProfile.create({ data: { id: 'no-owner', name: 'Dona', email: 'no-owner@atelier.test' } });
  mocks.user = { id: 'no-seller' };
});
afterAll(async () => { await prisma.memberProfile.deleteMany(); });

describe('avisos: the person', () => {
  test('starts with everything off, on this device and in every kind', async () => {
    const response = await GET();
    expect(await response.json()).toEqual({ preferences: { followUp: false, morning: false, darwin: false }, device: false });
  });

  test('turns each kind on and off by itself', async () => {
    await PUT(send('PUT', { followUp: true }));
    await PUT(send('PUT', { darwin: true }));
    await PUT(send('PUT', { followUp: false }));
    expect((await (await GET()).json()).preferences).toEqual({ followUp: false, morning: false, darwin: true });
    mocks.user = { id: 'no-owner' };
    expect((await (await GET()).json()).preferences.darwin).toBe(false);
  });

  test('refuses anything else in the preferences', async () => {
    expect((await PUT(send('PUT', { followUp: 'sim' }))).status).toBe(400);
    expect((await PUT(send('PUT', { organizationId: 'outra' }))).status).toBe(400);
  });

  test('nobody signed in gets nothing', async () => {
    mocks.user = null;
    for (const response of [await GET(), await PUT(send('PUT', {})), await POST(send('POST', { subscription: subscription() })), await DELETE()]) {
      expect(response.status).toBe(401);
    }
  });

  test('without the keys the whole thing does not exist', async () => {
    vi.stubEnv('VAPID_PRIVATE_KEY', '');
    for (const response of [await GET(), await PUT(send('PUT', { darwin: true })), await POST(send('POST', { subscription: subscription() })), await DELETE()]) {
      expect(response.status).toBe(404);
    }
    expect(await prisma.notificationPreference.count()).toBe(0);
  });
});

describe('avisos: this device', () => {
  test('is turned on and off for the account in use, with the mark of its password', async () => {
    expect((await POST(send('POST', { subscription: subscription() }))).status).toBe(204);
    expect((await (await GET()).json()).device).toBe(true);
    expect(await rows()).toMatchObject([{ memberId: 'no-seller', passwordStamp: 'marca-1', endpoint: subscription().endpoint }]);
    // The browser keeps an id of its own, out of reach of the page.
    expect([...mocks.jar.keys()]).toContain('arvello.device');

    expect((await DELETE()).status).toBe(204);
    expect(await rows()).toEqual([]);
  });

  test('two accounts on one device each keep their own, and a new address replaces the old one for both', async () => {
    await POST(send('POST', { subscription: subscription() }));
    mocks.user = { id: 'no-owner' };
    await POST(send('POST', { subscription: subscription() }));
    await POST(send('POST', { subscription: subscription('https://fcm.googleapis.com/fcm/send/novo') }));
    expect((await rows()).map((row) => [row.memberId, row.endpoint.split('/').at(-1)]).sort())
      .toEqual([['no-owner', 'novo'], ['no-seller', 'novo']]);
  });

  test('a device that lost its id does not leave a second copy behind', async () => {
    await POST(send('POST', { subscription: subscription() }));
    mocks.jar.clear();
    mocks.user = { id: 'no-owner' };
    await POST(send('POST', { subscription: subscription() }));
    expect((await rows()).map((row) => row.memberId)).toEqual(['no-owner']);
  });

  test('keeps at most five devices per person, dropping the one unused the longest', async () => {
    for (let index = 0; index < 6; index++) {
      mocks.jar.clear();
      await POST(send('POST', { subscription: subscription(`https://fcm.googleapis.com/fcm/send/a${index}`) }));
    }
    expect((await rows()).map((row) => row.endpoint.split('/').at(-1))).toEqual(['a1', 'a2', 'a3', 'a4', 'a5']);
  });

  test('accepts only the push services of the browsers, over https', async () => {
    for (const endpoint of [
      'https://fcm.googleapis.com/fcm/send/x', 'https://updates.push.services.mozilla.com/wpush/v2/x',
      'https://web.push.apple.com/QGx', 'https://wns2-db5p.notify.windows.com/w/?token=x'
    ]) expect((await POST(send('POST', { subscription: subscription(endpoint) }))).status, endpoint).toBe(204);
    for (const endpoint of [
      'http://fcm.googleapis.com/fcm/send/x', 'https://127.0.0.1/x', 'https://[::1]/x', 'https://localhost/x',
      'https://169.254.169.254/latest', 'https://fcm.googleapis.com.example.com/x', 'https://example.com/fcm.googleapis.com',
      'https://notify.windows.com.example.com/x', 'https://evilpush.apple.com/x', 'https://fcm.googleapis.com:8443/x',
      'https://user:pw@fcm.googleapis.com/x', `https://fcm.googleapis.com/${'a'.repeat(3000)}`, 'nada'
    ]) expect((await POST(send('POST', { subscription: subscription(endpoint) }))).status, endpoint.slice(0, 60)).toBe(400);
    for (const bad of [{ p256dh: 'curta', auth: keys.auth }, { p256dh: keys.p256dh, auth: 'x'.repeat(500) }]) {
      expect((await POST(send('POST', { subscription: { endpoint: subscription().endpoint, keys: bad } }))).status).toBe(400);
    }
    expect((await POST(new Request('http://localhost', { method: 'POST', body: 'nada' }))).status).toBe(400);
  });

  test('an account this device does not remember cannot leave notices behind', async () => {
    vi.stubEnv('AUTH_SECRET', 'segredo-de-teste');
    mocks.jar.set('authjs.session-token', await encode({ token: { sub: 'no-seller', keep: false }, secret: 'segredo-de-teste', salt: 'authjs.session-token' }));
    const response = await POST(send('POST', { subscription: subscription() }));
    expect(response.status).toBe(409);
    expect(await rows()).toEqual([]);
  });
});
