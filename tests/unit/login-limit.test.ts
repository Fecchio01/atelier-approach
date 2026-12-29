import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

import { prisma } from '../../lib/db';
import { signInMember } from '../../lib/login';
import { hashPassword } from '../../lib/password';

const from = (ip: string) => new Headers({ 'x-vercel-forwarded-for': ip });
const EMAIL = 'membro@atelier.local';
const PASSWORD = 'senha-certa-123';
// Every attempt checks a real password hash, so dozens of them need more than the default five seconds.
const MANY_ATTEMPTS_MS = 30_000;
const inTens = async (total: number, attempt: (index: number) => Promise<unknown>) => {
  for (let start = 0; start < total; start += 10) await Promise.all(Array.from({ length: Math.min(10, total - start) }, (_, offset) => attempt(start + offset)));
};
const wrong = async (times: number, email = EMAIL, headers = from('203.0.113.7')) => {
  const results = [];
  for (let i = 0; i < times; i += 1) results.push((await signInMember(email, 'errada', headers)).status);
  return results;
};

beforeEach(async () => {
  vi.stubEnv('VERCEL', '1');
  await prisma.attemptLimit.deleteMany();
  await prisma.memberProfile.deleteMany();
  await prisma.memberProfile.create({ data: { id: 'member-limit', name: 'Membro', email: EMAIL } });
  await prisma.memberCredential.create({ data: { memberId: 'member-limit', email: EMAIL, passwordHash: await hashPassword(PASSWORD) } });
});
afterEach(() => { vi.useRealTimers(); vi.unstubAllEnvs(); });

describe('password attempts', () => {
  test('five wrong passwords block the account for fifteen minutes, even with the right one', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    expect(await wrong(5)).toEqual(Array(5).fill('invalid'));
    expect((await signInMember(EMAIL, PASSWORD, from('198.51.100.1'))).status).toBe('blocked');
    vi.advanceTimersByTime(14 * 60_000);
    expect((await signInMember(EMAIL, PASSWORD, from('198.51.100.1'))).status).toBe('blocked');
    vi.advanceTimersByTime(60_001);
    await expect(signInMember(EMAIL, PASSWORD, from('198.51.100.1'))).resolves.toMatchObject({ status: 'ok', member: { id: 'member-limit' } });
  });

  test('an e-mail without an account is answered and blocked the same way', async () => {
    expect(await wrong(6, 'ninguem@atelier.local')).toEqual([...Array(5).fill('invalid'), 'blocked']);
  });

  test('a right password clears the wrong ones', async () => {
    await wrong(4);
    expect((await signInMember(EMAIL, PASSWORD, from('203.0.113.7'))).status).toBe('ok');
    expect(await wrong(5)).toEqual(Array(5).fill('invalid'));
  });

  test('simultaneous guesses do not get past the limit', async () => {
    const results = await Promise.all(Array.from({ length: 20 }, () => signInMember(EMAIL, 'errada', from('203.0.113.7'))));
    expect(results.filter(({ status }) => status === 'invalid')).toHaveLength(5);
  });

  test('one origin trying many accounts is blocked, far above what one account allows', async () => {
    await inTens(50, async (i) => expect(await wrong(1, `pessoa${i}@atelier.local`)).toEqual(['invalid']));
    expect((await signInMember(EMAIL, PASSWORD, from('203.0.113.7'))).status).toBe('blocked');
    expect((await signInMember(EMAIL, PASSWORD, from('198.51.100.1'))).status).toBe('ok');
  }, MANY_ATTEMPTS_MS);

  test('successful entries from a shared office do not add up', async () => {
    for (let i = 0; i < 60; i += 1) expect((await signInMember(EMAIL, PASSWORD, from('203.0.113.7'))).status).toBe('ok');
  }, MANY_ATTEMPTS_MS);

  test('a value the client writes in x-forwarded-for does not change the origin Vercel saw', async () => {
    await inTens(50, async (i) => {
      await signInMember(`pessoa${i}@atelier.local`, 'errada', new Headers({ 'x-vercel-forwarded-for': '203.0.113.7', 'x-forwarded-for': `10.0.0.${i}` }));
    });
    expect((await signInMember(EMAIL, PASSWORD, from('203.0.113.7'))).status).toBe('blocked');
  }, MANY_ATTEMPTS_MS);

  test('keeps neither the e-mail nor the address, and drops what expired', async () => {
    vi.useFakeTimers({ toFake: ['Date'] });
    await wrong(1);
    const stored = JSON.stringify(await prisma.attemptLimit.findMany());
    expect(stored).not.toContain('membro');
    expect(stored).not.toContain('203.0.113.7');
    vi.advanceTimersByTime(15 * 60_000 + 1);
    await wrong(1, 'outra@atelier.local', from('198.51.100.1'));
    expect(await prisma.attemptLimit.count()).toBe(2);
  });

  test('an unknown e-mail takes about as long to refuse as a wrong password', async () => {
    const time = async (email: string) => {
      const start = performance.now();
      for (let i = 0; i < 4; i += 1) await signInMember(email, 'errada', from('203.0.113.7'));
      return performance.now() - start;
    };
    await time('aquecimento@atelier.local');
    expect(await time('ninguem@atelier.local')).toBeGreaterThan(await time(EMAIL) / 2);
  });
});
