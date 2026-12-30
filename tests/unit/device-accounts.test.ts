import { beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';

vi.unmock('@/lib/tenant');

const state = vi.hoisted(() => ({
  jar: new Map<string, { value: string; options: Record<string, unknown> }>(),
  session: null as null | { user: { id: string; organizationId: string } },
  signedIn: [] as string[], signedOut: 0
}));
vi.mock('next/headers', () => ({
  headers: async () => new Headers({ host: 'app.test', 'x-forwarded-proto': 'https' }),
  cookies: async () => ({
    get: (name: string) => state.jar.has(name) ? { name, value: state.jar.get(name)!.value } : undefined,
    getAll: () => [...state.jar].map(([name, { value }]) => ({ name, value })),
    set: (name: string, value: string, options: Record<string, unknown> = {}) => { state.jar.set(name, { value, options }); },
    delete: (name: string) => { state.jar.delete(typeof name === 'string' ? name : (name as { name: string }).name); }
  })
}));
vi.mock('@/lib/auth', () => ({
  auth: async () => state.session,
  getCurrentUser: async () => state.session && { id: state.session.user.id, name: state.session.user.id === 'da-ana' ? 'Ana Aurora' : 'Bruno Horizonte' },
  signIn: async (_provider: string, { account }: { account: string }) => { state.signedIn.push(account); },
  signOut: async () => { state.signedOut += 1; state.session = null; }
}));

import { encode } from 'next-auth/jwt';

import { GET, POST } from '../../app/api/accounts/route';
import { unscopedPrisma } from '../../lib/db';
import { deviceAccounts } from '../../lib/device-accounts';
import { credentialStamp, forgetAccounts, maxSavedAccounts, rememberAccount, rememberCurrentSession, savedAccounts, type SavedAccount } from '../../lib/saved-accounts';

const logo = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==';
const people = {
  ana: { id: 'da-ana', org: 'da-aurora', name: 'Ana Aurora', email: 'ana@da.test', hash: 'hash-ana' },
  bruno: { id: 'da-bruno', org: 'da-horizonte', name: 'Bruno Horizonte', email: 'bruno@da.test', hash: 'hash-bruno' }
};
const saved = (who: keyof typeof people): SavedAccount => ({ sub: people[who].id, org: people[who].org, email: people[who].email, pw: credentialStamp(people[who].hash) });
const signedInAs = (who: keyof typeof people | null) => {
  state.session = who && { user: { id: people[who].id, organizationId: people[who].org } };
};
/** The session cookie next-auth would hold for this person. */
async function setSessionCookie(who: keyof typeof people, extra: Record<string, unknown> = {}) {
  const name = '__Secure-authjs.session-token';
  const { id, org, email, hash } = people[who];
  state.jar.set(name, { value: await encode({ token: { sub: id, org, email, pw: credentialStamp(hash), ...extra }, secret: process.env.AUTH_SECRET!, salt: name }), options: {} });
  signedInAs(who);
}
const post = (fields: Record<string, string>, headers: Record<string, string> = { origin: 'https://app.test', 'sec-fetch-site': 'same-origin' }) =>
  POST(new Request('https://app.test/api/accounts', { method: 'POST', headers: { host: 'app.test', ...headers }, body: new URLSearchParams(fields) }));
const listed = async () => (await (await GET()).json() as { accounts: Record<string, unknown>[] }).accounts;

beforeAll(async () => {
  for (const [key, { id, org, name, email, hash }] of Object.entries(people)) {
    const company = { name: key === 'ana' ? 'Aurora Climatização' : 'Horizonte Contabilidade', brandPrimary: key === 'ana' ? '#0b1f4d' : '#fde047', logo: key === 'ana' ? logo : null };
    await unscopedPrisma.memberProfile.deleteMany({ where: { id } });
    await unscopedPrisma.organization.upsert({ where: { id: org }, create: { id: org, inviteToken: `${org}-convite`, ...company }, update: company });
    await unscopedPrisma.memberProfile.create({ data: { id, organizationId: org, name, email, role: 'OWNER', credential: { create: { email, passwordHash: hash } } } });
  }
});

beforeEach(async () => {
  state.jar.clear();
  state.signedIn = [];
  state.signedOut = 0;
  signedInAs(null);
  await unscopedPrisma.memberProfile.updateMany({ where: { id: { in: ['da-ana', 'da-bruno'] } }, data: { removedAt: null } });
  await unscopedPrisma.memberCredential.update({ where: { memberId: 'da-bruno' }, data: { passwordHash: 'hash-bruno' } });
});

describe('the accounts kept in the device', () => {
  test('are encrypted cookies the page cannot read, for 30 days, with no password', async () => {
    await rememberAccount(saved('ana'));
    const [[name, cookie]] = [...state.jar];
    expect(name).toBe('__Host-arvello.saved.0');
    expect(cookie.options).toEqual({ httpOnly: true, secure: true, sameSite: 'lax', path: '/', maxAge: 30 * 24 * 60 * 60 });
    expect(cookie.value).not.toContain('da-ana');
    expect(Buffer.from(cookie.value.split('.')[0], 'base64url').toString()).toContain('"alg":"dir"');
    expect(await savedAccounts()).toEqual([saved('ana')]);
  });

  test(`are at most ${5}, one per login, and each cookie fits what browsers accept`, async () => {
    expect(maxSavedAccounts).toBe(5);
    const long = (index: number) => ({ sub: `member-${'x'.repeat(40)}-${index}`, org: 'o'.repeat(36), email: `${'e'.repeat(150)}@${index}.test`, pw: 'p'.repeat(22) });
    for (let index = 0; index < 5; index += 1) expect(await rememberAccount(long(index))).toBe(true);
    expect(await rememberAccount(long(5))).toBe(false);
    expect(await rememberAccount(long(2))).toBe(true);
    expect(await savedAccounts()).toHaveLength(5);
    const sizes = [...state.jar].map(([name, { value }]) => name.length + value.length);
    expect(Math.max(...sizes)).toBeLessThan(1000);
  });

  test('a cookie edited by hand counts for nothing', async () => {
    await rememberAccount(saved('ana'));
    const [name, cookie] = [...state.jar][0];
    state.jar.set(name, { ...cookie, value: `${cookie.value.slice(0, -6)}AAAAAA` });
    expect(await savedAccounts()).toEqual([]);
  });

  test('keeps the current session, unless it asked not to be remembered', async () => {
    await setSessionCookie('ana', { keep: false });
    await rememberCurrentSession();
    expect(await savedAccounts()).toEqual([]);
    await setSessionCookie('ana');
    await rememberCurrentSession();
    expect(await savedAccounts()).toEqual([saved('ana')]);
  });
});

describe('the list', () => {
  test('shows name, company, colour and logo of each account, each from its own company, and marks the current one', async () => {
    await rememberAccount(saved('ana'));
    await rememberAccount(saved('bruno'));
    await setSessionCookie('bruno');
    expect(await listed()).toEqual([
      { id: 'da-bruno', current: true, ok: true, name: 'Bruno Horizonte', company: 'Horizonte Contabilidade', color: '#fde047', onColor: '#000000', logo: null },
      { id: 'da-ana', current: false, ok: true, name: 'Ana Aurora', company: 'Aurora Climatização', color: '#0b1f4d', onColor: '#ffffff', logo: { url: logo, tone: 'mixed' } }
    ]);
    const text = JSON.stringify(await listed());
    expect(text).not.toContain(saved('ana').pw);
    for (const [, { value }] of state.jar) expect(text).not.toContain(value);
  });

  test.each([
    ['was removed from the company', () => unscopedPrisma.memberProfile.update({ where: { id: 'da-bruno' }, data: { removedAt: new Date() } })],
    ['had the password changed', () => unscopedPrisma.memberCredential.update({ where: { memberId: 'da-bruno' }, data: { passwordHash: 'another' } })]
  ])('an account whose person %s only asks to sign in again, and tells nothing', async (_why, lose) => {
    await rememberAccount(saved('ana'));
    await rememberAccount(saved('bruno'));
    await setSessionCookie('ana');
    await lose();
    const list = await listed();
    expect(list[1]).toEqual({ id: 'da-bruno', current: false, ok: false, email: 'bruno@da.test' });
    expect(list[0]).toMatchObject({ ok: true, company: 'Aurora Climatização' });

    const response = await post({ action: 'switch', account: 'da-bruno', from: 'da-ana' });
    expect(response.headers.get('location')).toBe('/login?adicionar=1&error=expired');
    expect(state.signedIn).toEqual([]);
    expect(state.session?.user.id).toBe('da-ana');
  });

  test('an account kept under another company than the person\'s is not opened', async () => {
    await rememberAccount({ ...saved('bruno'), org: 'da-aurora' });
    expect(await deviceAccounts()).toEqual([{ id: 'da-bruno', current: false, ok: false, email: 'bruno@da.test' }]);
  });
});

describe('the accounts route', () => {
  beforeEach(async () => {
    await rememberAccount(saved('ana'));
    await setSessionCookie('ana');
  });

  test('switches only to an account of this device', async () => {
    const refused = await post({ action: 'switch', account: 'da-bruno', from: 'da-ana' });
    expect(refused.status).toBe(403);
    expect(state.signedIn).toEqual([]);

    await rememberAccount(saved('bruno'));
    const response = await post({ action: 'switch', account: 'da-bruno', from: 'da-ana' });
    expect([response.status, response.headers.get('location')]).toEqual([303, '/']);
    expect(state.signedIn).toEqual(['da-bruno']);
  });

  test('after switching, goes where a notice pointed, and nowhere else', async () => {
    await rememberAccount(saved('bruno'));
    const open = async (fields: Record<string, string>) => (await post({ action: 'switch', account: 'da-bruno', from: 'da-ana', ...fields })).headers.get('location');
    expect(await open({ para: 'empresa', item: 'empresa-1' })).toBe('/crm?lead=empresa-1');
    expect(await open({ para: 'darwin' })).toBe('/agentes');
    expect(await open({ para: 'https://evil.test', item: '//evil.test' })).toBe('/');
    expect(await open({ para: 'empresa', item: '../../login' })).toBe('/');
  });

  test.each([
    ['of another site', { origin: 'https://evil.test', 'sec-fetch-site': 'cross-site' }],
    ['of a sibling site', { origin: 'https://app.test', 'sec-fetch-site': 'same-site' }],
    ['that says no origin', {}],
    ['from a page without origin', { origin: 'null' }]
  ] as [string, Record<string, string>][])('refuses a request %s', async (_name, headers) => {
    await rememberAccount(saved('bruno'));
    for (const action of ['switch', 'add', 'remove', 'signout', 'signout-all']) {
      expect((await post({ action, account: 'da-bruno', from: 'da-ana' }, headers)).status, action).toBe(403);
    }
    expect(await savedAccounts()).toHaveLength(2);
    expect([state.signedIn, state.signedOut]).toEqual([[], 0]);
  });

  test('does nothing for a form left open in the previous account', async () => {
    await rememberAccount(saved('bruno'));
    await setSessionCookie('bruno');
    for (const action of ['signout', 'signout-all', 'remove']) {
      expect((await post({ action, account: 'da-bruno', from: 'da-ana' })).headers.get('location')).toBe('/');
    }
    expect([await savedAccounts().then((list) => list.length), state.signedOut]).toEqual([2, 0]);
  });

  test('keeps the current account before adding another, and stops at the limit', async () => {
    await forgetAccounts();
    expect((await post({ action: 'add', from: 'da-ana' })).headers.get('location')).toBe('/login?adicionar=1');
    expect(await savedAccounts()).toEqual([saved('ana')]);
    for (let index = 0; index < 4; index += 1) await rememberAccount({ ...saved('bruno'), sub: `other-${index}` });
    expect((await post({ action: 'add', from: 'da-ana' })).headers.get('location')).toBe('/login?adicionar=1&error=full');
  });

  test('removes another account and stays signed in', async () => {
    await rememberAccount(saved('bruno'));
    await post({ action: 'remove', account: 'da-bruno', from: 'da-ana' });
    expect(await savedAccounts()).toEqual([saved('ana')]);
    expect(state.signedOut).toBe(0);
  });

  test('signs out of the current account and forgets it, keeping the others', async () => {
    await rememberAccount(saved('bruno'));
    const response = await post({ action: 'signout', from: 'da-ana' });
    expect(response.headers.get('location')).toBe('/login');
    expect(await savedAccounts()).toEqual([saved('bruno')]);
    expect([state.signedOut, state.signedIn]).toEqual([1, []]);
  });

  test('signs out of all', async () => {
    await rememberAccount(saved('bruno'));
    await post({ action: 'signout-all', from: 'da-ana' });
    expect(await savedAccounts()).toEqual([]);
    expect(state.signedOut).toBe(1);
  });
});
