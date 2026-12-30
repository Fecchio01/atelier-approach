import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';

vi.unmock('@/lib/tenant');

const state = vi.hoisted(() => ({ jar: new Map<string, string>(), session: null as null | { user: { id: string; organizationId: string } } }));
vi.mock('next/headers', () => ({
  headers: async () => new Headers({ host: 'app.test' }),
  cookies: async () => ({
    get: (name: string) => state.jar.has(name) ? { name, value: state.jar.get(name)! } : undefined,
    getAll: () => [...state.jar].map(([name, value]) => ({ name, value })),
    set: (name: string, value: string) => { state.jar.set(name, value); }
  })
}));
vi.mock('@/lib/auth', () => ({
  auth: async () => state.session,
  getCurrentUser: async () => state.session && { id: state.session.user.id },
  signIn: async () => {},
  signOut: async () => { state.session = null; }
}));

import { POST as accounts } from '../../app/api/accounts/route';
import { unscopedPrisma } from '../../lib/db';
import { storePassword } from '../../lib/member-credentials';
import { credentialStamp, rememberAccount } from '../../lib/saved-accounts';
import { enterAccount } from '../../lib/sign-in';
import { encode } from 'next-auth/jwt';
import { removeMember } from '../../lib/team';
import { runAsOrganization } from '../../lib/tenant';

const device = 'aparelhoDaAnaEDoBruno1';
const people = { ana: { id: 'st-ana', org: 'st-aurora' }, bruno: { id: 'st-bruno', org: 'st-horizonte' } };
const left = async () => (await unscopedPrisma.pushSubscription.findMany({ where: { memberId: { startsWith: 'st-' } } }))
  .map((row) => `${row.memberId}@${row.deviceId === device ? 'este' : 'outro'}`).sort();
const post = (fields: Record<string, string>) => accounts(new Request('http://app.test/api/accounts', {
  method: 'POST', headers: { host: 'app.test', origin: 'http://app.test', 'sec-fetch-site': 'same-origin' }, body: new URLSearchParams(fields)
}));
const signedInAs = (who: keyof typeof people) => { state.session = { user: { id: people[who].id, organizationId: people[who].org } }; };

async function clean() {
  await unscopedPrisma.memberProfile.deleteMany({ where: { id: { startsWith: 'st-' } } });
  await unscopedPrisma.organization.deleteMany({ where: { id: { startsWith: 'st-' } } });
}
beforeAll(async () => {
  await clean();
  for (const { org } of Object.values(people)) await unscopedPrisma.organization.create({ data: { id: org, name: org, inviteToken: `${org}-convite` } });
});
beforeEach(async () => {
  await unscopedPrisma.memberProfile.deleteMany({ where: { id: { startsWith: 'st-' } } });
  for (const { id, org } of Object.values(people)) {
    await unscopedPrisma.memberProfile.create({ data: { id, organizationId: org, name: id, email: `${id}@atelier.test`, role: id === 'st-ana' ? 'SELLER' : 'OWNER' } });
    for (const deviceId of [device, 'outroAparelho-123456x']) {
      await unscopedPrisma.pushSubscription.create({ data: { organizationId: org, memberId: id, deviceId, endpoint: `https://fcm.googleapis.com/fcm/send/${deviceId}`, p256dh: 'p', auth: 'a' } });
    }
  }
  await unscopedPrisma.memberProfile.create({ data: { id: 'st-chefe', organizationId: 'st-aurora', name: 'Chefe', email: 'st-chefe@atelier.test', role: 'OWNER' } });
  state.jar.clear();
  state.jar.set('arvello.device', device);
  signedInAs('ana');
});
afterAll(clean);

const everything = ['st-ana@este', 'st-ana@outro', 'st-bruno@este', 'st-bruno@outro'];

describe('notices stop', () => {
  test('on signing out: that account, on this device only', async () => {
    await post({ action: 'signout', from: 'st-ana' });
    expect(await left()).toEqual(['st-ana@outro', 'st-bruno@este', 'st-bruno@outro']);
  });

  test('on removing another account from the device', async () => {
    await rememberAccount({ sub: 'st-bruno', org: 'st-horizonte', email: 'st-bruno@atelier.test', pw: credentialStamp(null) });
    await post({ action: 'remove', account: 'st-bruno', from: 'st-ana' });
    expect(await left()).toEqual(['st-ana@este', 'st-ana@outro', 'st-bruno@outro']);
  });

  test('on “Sair de todas”: every account of this device', async () => {
    await post({ action: 'signout-all', from: 'st-ana' });
    expect(await left()).toEqual(['st-ana@outro', 'st-bruno@outro']);
  });

  test('on signing in without asking to be remembered', async () => {
    vi.stubEnv('AUTH_SECRET', 'segredo-de-teste');
    state.jar.set('authjs.session-token', await encode({ token: { sub: 'st-ana', org: 'st-aurora', keep: false }, secret: 'segredo-de-teste', salt: 'authjs.session-token' }));
    await enterAccount('st-ana@atelier.test', 'senha', false);
    expect(await left()).toEqual(['st-ana@outro', 'st-bruno@este', 'st-bruno@outro']);
  });

  test('not on a refused or stale request', async () => {
    await post({ action: 'remove', account: 'st-bruno', from: 'st-ana' });
    await post({ action: 'signout-all', from: 'outra-conta' });
    expect(await left()).toEqual(everything);
  });

  test('on being removed from the team: every device of that person', async () => {
    await runAsOrganization('st-aurora', () => removeMember({ id: 'st-chefe', role: 'OWNER' }, 'st-ana'));
    expect(await left()).toEqual(['st-bruno@este', 'st-bruno@outro']);
  });

  test('on a new password, changed or recovered: every device of that person', async () => {
    await runAsOrganization('st-aurora', () => unscopedPrisma.$transaction((tx) => storePassword(tx, { id: 'st-ana', email: 'st-ana@atelier.test' }, 'outro-hash')));
    expect(await left()).toEqual(['st-bruno@este', 'st-bruno@outro']);
  });
});
