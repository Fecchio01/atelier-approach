import { encode } from 'next-auth/jwt';
import { beforeEach, describe, expect, test, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ session: null as null | { user: Record<string, unknown> }, jar: new Map<string, string>() }));
vi.mock('next/headers', () => ({
  headers: async () => new Headers(),
  cookies: async () => ({
    get: (name: string) => mocks.jar.has(name) ? { name, value: mocks.jar.get(name)! } : undefined,
    getAll: () => [...mocks.jar].map(([name, value]) => ({ name, value })),
    set: (name: string, value: string) => { mocks.jar.set(name, value); }
  })
}));
vi.mock('next-auth', () => ({ default: () => ({ auth: async () => mocks.session, handlers: {}, signIn: vi.fn(), signOut: vi.fn() }), CredentialsSignin: class extends Error {} }));
vi.mock('next-auth/providers/credentials', () => ({ default: (options: object) => options }));

import { getCurrentUser } from '../../lib/auth';
import { prisma } from '../../lib/db';
import { emailSettings } from '../../lib/email';
import { signInMember } from '../../lib/login';
import { authenticateMember, changeMemberPassword, changeOwnPassword } from '../../lib/member-credentials';
import { hashPassword } from '../../lib/password';
import { allowResetRequest, isResetCodeValid, resetPassword, sendResetLink } from '../../lib/password-reset';
import { rememberCurrentSession, savedAccounts } from '../../lib/saved-accounts';

const email = 'pr-pessoa@atelier.test';
const sent: { to: string[]; subject: string; text: string; html: string }[] = [];
let failSending = false;

const codeIn = (text: string) => /#([A-Za-z0-9_-]+)/.exec(text)![1];
const lastCode = () => codeIn(sent.at(-1)!.text);
const headers = () => new Headers();
const stampOf = async () => (await prisma.memberProfile.findUniqueOrThrow({ where: { id: 'pr-pessoa' } })).passwordStamp;

beforeEach(async () => {
  vi.stubEnv('RESEND_API_KEY', 'chave-de-teste');
  vi.stubEnv('EMAIL_FROM', 'Arvello <nao-responda@atelier.test>');
  vi.stubEnv('APP_URL', 'https://app.atelier.test/');
  vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
    expect(url).toBe('https://api.resend.com/emails');
    if (failSending) throw new Error('offline');
    sent.push(JSON.parse(String(init.body)));
    return new Response('{"id":"1"}', { status: 200 });
  }));
  sent.length = 0;
  failSending = false;
  mocks.session = null;
  mocks.jar.clear();
  await prisma.attemptLimit.deleteMany();
  await prisma.memberProfile.deleteMany();
  await prisma.memberProfile.create({ data: { id: 'pr-pessoa', name: '<b>Pessoa</b>', email, credential: { create: { email, passwordHash: await hashPassword('senha-antiga') } } } });
}, 30_000);

describe('asking for a link', () => {
  test('sends one link built from the configured address and keeps only the hash of the code', async () => {
    await sendResetLink(' PR-Pessoa@atelier.test ');

    expect(sent).toHaveLength(1);
    expect(sent[0].to).toEqual([email]);
    expect(sent[0].text).toContain('https://app.atelier.test/redefinir-senha#');
    expect(sent[0].html).not.toContain('<b>Pessoa');
    const code = lastCode();
    // 128 bits or more.
    expect(Buffer.from(code, 'base64url').length).toBeGreaterThanOrEqual(16);
    const row = await prisma.passwordReset.findUniqueOrThrow({ where: { memberId: 'pr-pessoa' } });
    expect(JSON.stringify(row)).not.toContain(code);
    expect(row.expiresAt.getTime() - Date.now()).toBeGreaterThan(29 * 60_000);
    expect(row.expiresAt.getTime() - Date.now()).toBeLessThanOrEqual(30 * 60_000);
  });

  test('sends nothing for an unknown, removed or environment account', async () => {
    vi.stubEnv('AUTH_INTERNAL_EMAIL', 'antiga@atelier.test');
    await sendResetLink('ninguem@atelier.test');
    await sendResetLink('antiga@atelier.test');
    await prisma.memberProfile.update({ where: { id: 'pr-pessoa' }, data: { removedAt: new Date() } });
    await sendResetLink(email);

    expect(sent).toEqual([]);
    expect(await prisma.passwordReset.count()).toBe(0);
  });

  test('a newer link replaces the earlier one', async () => {
    await sendResetLink(email);
    const first = lastCode();
    await sendResetLink(email);

    await expect(isResetCodeValid(first)).resolves.toBe(false);
    await expect(isResetCodeValid(lastCode())).resolves.toBe(true);
  });

  test('a failure to send stays quiet and nothing personal is logged', async () => {
    failSending = true;
    const log = vi.spyOn(console, 'error').mockImplementation(() => {});
    await expect(sendResetLink(email)).resolves.toBeUndefined();
    expect(JSON.stringify(log.mock.calls)).not.toContain(email);
    log.mockRestore();
  });

  test('is limited per address without touching the latest link', async () => {
    const answers = [];
    for (let i = 0; i < 5; i += 1) answers.push(await allowResetRequest(email, headers()));
    expect(answers).toEqual([true, true, true, false, false]);
    // Unknown addresses are counted the same way.
    for (let i = 0; i < 3; i += 1) await allowResetRequest('ninguem@atelier.test', headers());
    await expect(allowResetRequest('ninguem@atelier.test', headers())).resolves.toBe(false);
  });

  test('is limited per origin when the host says where a request came from', async () => {
    vi.stubEnv('VERCEL', '1');
    const from = new Headers({ 'x-vercel-forwarded-for': '203.0.113.7' });
    const answers = [];
    for (let i = 0; i < 12; i += 1) answers.push(await allowResetRequest(`p${i}@atelier.test`, from));
    expect(answers.filter(Boolean)).toHaveLength(10);
    // The owner of an address asking from elsewhere is not affected.
    await expect(allowResetRequest(email, new Headers({ 'x-vercel-forwarded-for': '198.51.100.1' }))).resolves.toBe(true);
  });

  test('needs a key, a sender and a safe public address', () => {
    expect(emailSettings()?.appUrl).toBe('https://app.atelier.test');
    for (const [name, value] of [['RESEND_API_KEY', ''], ['EMAIL_FROM', ''], ['APP_URL', ''], ['APP_URL', 'http://app.atelier.test'], ['APP_URL', 'nada']]) {
      vi.stubEnv(name, value);
      expect(emailSettings(), `${name}=${value}`).toBeNull();
      vi.stubEnv(name, name === 'RESEND_API_KEY' ? 'k' : name === 'EMAIL_FROM' ? 'a@atelier.test' : 'https://app.atelier.test');
    }
    vi.stubEnv('APP_URL', 'http://127.0.0.1:3000');
    expect(emailSettings()?.appUrl).toBe('http://127.0.0.1:3000');
  });
});

describe('choosing a new password', () => {
  const link = async () => { await sendResetLink(email); return lastCode(); };

  test('replaces the password once, frees a blocked sign-in and tells by e-mail with no link', async () => {
    for (let i = 0; i < 6; i += 1) await signInMember(email, 'errada', headers());
    await expect(signInMember(email, 'senha-antiga', headers())).resolves.toEqual({ status: 'blocked' });
    const code = await link();
    // Opening the page asks this and spends nothing.
    await expect(isResetCodeValid(code)).resolves.toBe(true);
    await expect(isResetCodeValid(code)).resolves.toBe(true);

    await expect(resetPassword(code, 'senha-nova-1')).resolves.toBe('ok');

    await expect(signInMember(email, 'senha-nova-1', headers())).resolves.toMatchObject({ status: 'ok' });
    await expect(authenticateMember(email, 'senha-antiga')).resolves.toBeNull();
    await expect(resetPassword(code, 'senha-nova-2')).resolves.toBe('invalid');
    await expect(isResetCodeValid(code)).resolves.toBe(false);
    expect(await stampOf()).toBeTruthy();
    const notice = sent.at(-1)!;
    expect(notice.subject).toContain('mudou');
    expect(notice.to).toEqual([email]);
    expect(notice.text + notice.html).not.toMatch(/https?:|href=/);
  }, 30_000);

  test('two submissions at once change it only once', async () => {
    const code = await link();
    const results = await Promise.all([resetPassword(code, 'primeira-senha'), resetPassword(code, 'segunda-senha')]);
    expect(results.filter((result) => result === 'ok')).toHaveLength(1);
    const accepted = await Promise.all(['primeira-senha', 'segunda-senha'].map((password) => authenticateMember(email, password)));
    expect(accepted.filter(Boolean)).toHaveLength(1);
  }, 30_000);

  test('refuses an expired link, a removed person, a made up code and a password outside the rules', async () => {
    const code = await link();
    await expect(resetPassword(code, 'curta')).resolves.toBe('password');
    await expect(resetPassword(code, 'x'.repeat(129))).resolves.toBe('password');
    await expect(resetPassword('codigo-inventado', 'senha-nova-1')).resolves.toBe('invalid');
    await prisma.memberProfile.update({ where: { id: 'pr-pessoa' }, data: { removedAt: new Date() } });
    await expect(resetPassword(code, 'senha-nova-1')).resolves.toBe('invalid');
    await prisma.memberProfile.update({ where: { id: 'pr-pessoa' }, data: { removedAt: null } });
    await prisma.passwordReset.updateMany({ data: { expiresAt: new Date(Date.now() - 1000) } });
    await expect(resetPassword(code, 'senha-nova-1')).resolves.toBe('invalid');
    await expect(isResetCodeValid(code)).resolves.toBe(false);
  });

  test('refuses everything while e-mail is not configured', async () => {
    const code = await link();
    vi.stubEnv('RESEND_API_KEY', '');
    await expect(isResetCodeValid(code)).resolves.toBe(false);
    await expect(resetPassword(code, 'senha-nova-1')).resolves.toBe('invalid');
  });
});

describe('sessions already open', () => {
  const sessionWith = (pw?: string) => ({ user: { id: 'pr-pessoa', email, name: 'Pessoa', organizationId: 'arvello', ...(pw === undefined ? {} : { pw }) } });

  test('an older session without a mark stays until the password changes', async () => {
    mocks.session = sessionWith();
    await expect(getCurrentUser()).resolves.toMatchObject({ id: 'pr-pessoa' });
    await changeMemberPassword({ id: 'pr-pessoa', email }, 'senha-antiga', 'senha-nova-1');
    await expect(getCurrentUser()).resolves.toBeNull();
  }, 30_000);

  test('only the session that carries the new mark remains, and the mark never leaves', async () => {
    const before = (await authenticateMember(email, 'senha-antiga'))!.pw;
    mocks.session = sessionWith(before);
    await expect(getCurrentUser()).resolves.toMatchObject({ id: 'pr-pessoa' });
    await sendResetLink(email);
    await resetPassword(lastCode(), 'senha-nova-1');

    await expect(getCurrentUser()).resolves.toBeNull();
    mocks.session = sessionWith((await authenticateMember(email, 'senha-nova-1'))!.pw);
    const user = await getCurrentUser();
    expect(user).toMatchObject({ id: 'pr-pessoa' });
    expect(user).not.toHaveProperty('pw');
  }, 30_000);
});

describe('remembering the open session', () => {
  const signedInWithoutMark = async () => mocks.jar.set('authjs.session-token', await encode({
    token: { sub: 'pr-pessoa', org: 'arvello', email }, secret: process.env.AUTH_SECRET!, salt: 'authjs.session-token'
  }));

  test('never brings back a session without a mark after the password changed', async () => {
    await signedInWithoutMark();
    await changeMemberPassword({ id: 'pr-pessoa', email }, 'senha-antiga', 'senha-nova-1');
    await rememberCurrentSession();
    await expect(savedAccounts()).resolves.toEqual([]);
  }, 30_000);

  test('still remembers one while the password is the same', async () => {
    await signedInWithoutMark();
    await rememberCurrentSession();
    await expect(savedAccounts()).resolves.toMatchObject([{ sub: 'pr-pessoa' }]);
  });
});

describe('changing the password while signed in', () => {
  test('limits guesses of the current password', async () => {
    const member = { id: 'pr-pessoa', email };
    const answers = [];
    for (let i = 0; i < 6; i += 1) answers.push(await changeOwnPassword(member, 'errada', 'senha-nova-1'));
    expect(answers).toEqual(['current', 'current', 'current', 'current', 'current', 'blocked']);
    await expect(changeOwnPassword(member, 'senha-antiga', 'senha-nova-1')).resolves.toBe('blocked');
  }, 30_000);

  test('ends a recovery link asked for before', async () => {
    await sendResetLink(email);
    const code = lastCode();
    await changeMemberPassword({ id: 'pr-pessoa', email }, 'senha-antiga', 'senha-nova-1');
    await expect(isResetCodeValid(code)).resolves.toBe(false);
  }, 30_000);
});
