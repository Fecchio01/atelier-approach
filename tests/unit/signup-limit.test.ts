import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

import { prisma } from '../../lib/db';
import { registerMember } from '../../lib/signup';

const person = (email: string) => ({ name: 'Pessoa Nova', email, password: 'senha-segura-123' });
const companies = () => prisma.organization.count({ where: { name: 'Empresa de Pessoa Nova' } });
const clean = async () => {
  await prisma.attemptLimit.deleteMany();
  await prisma.memberProfile.deleteMany();
  await prisma.organization.deleteMany({ where: { name: 'Empresa de Pessoa Nova' } });
};

beforeEach(clean);
afterEach(clean);

describe('sign-up', () => {
  test('one origin can only create so many accounts per hour', async () => {
    for (let i = 0; i < 20; i += 1) expect((await registerMember(person(`novo${i}@atelier.local`), undefined, '203.0.113.7')).error).toBeUndefined();
    expect(await registerMember(person('mais@atelier.local'), undefined, '203.0.113.7')).toEqual({ error: 'limit' });
    expect((await registerMember(person('mais@atelier.local'), undefined, '198.51.100.1')).error).toBeUndefined();
    // Each account hashes a real password, which can pass the default five seconds on a busy machine.
  }, 30_000);

  test('a sign-up that fails halfway leaves no company without an owner', async () => {
    const results = await Promise.allSettled([1, 2, 3].map(() => registerMember(person('mesmo@atelier.local'), undefined, '203.0.113.7')));
    expect(results.map((result) => result.status === 'fulfilled' ? result.value.error ?? 'ok' : 'thrown').sort()).toEqual(['email', 'email', 'ok']);
    expect(await companies()).toBe(1);
  });
});
