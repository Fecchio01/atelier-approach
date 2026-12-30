import { createHmac } from 'node:crypto';
import { decode, encode } from 'next-auth/jwt';
import { cookies, headers } from 'next/headers';

import { prisma } from './db';
import { runAsOrganization } from './tenant';

/*
 * The accounts this device remembers. One encrypted HttpOnly cookie each, so the page never reads them,
 * each stays far below the 4 KB a browser accepts, and five together far below the header limit of the host.
 * They never hold the password or the session token: only who it was, to be checked again on every use.
 */

export const maxSavedAccounts = 5;
const lifetime = 30 * 24 * 60 * 60;

export type SavedAccount = {
  sub: string;
  org: string;
  /** Kept to name an account that can no longer be opened, without reading anything about it. */
  email: string;
  /** Which password it was signed in with: changing it ends what was remembered. */
  pw: string;
};

async function secureSite() {
  return (await headers()).get('x-forwarded-proto')?.split(',')[0] === 'https';
}
const slotName = (secure: boolean, slot: number) => `${secure ? '__Host-' : ''}arvello.saved.${slot}`;
const sessionName = (secure: boolean) => `${secure ? '__Secure-' : ''}authjs.session-token`;
const secret = () => process.env.AUTH_SECRET!;

export const credentialStamp = (passwordHash: string | null | undefined) =>
  passwordHash ? createHmac('sha256', secret()).update(passwordHash).digest('base64url').slice(0, 22) : '';

async function read(value: string | undefined, salt: string) {
  if (!value) return null;
  // A cookie that expired or was edited is as good as none.
  try { return await decode({ token: value, secret: secret(), salt }); } catch { return null; }
}

async function slots() {
  const [jar, secure] = [await cookies(), await secureSite()];
  return Promise.all(Array.from({ length: maxSavedAccounts }, async (_, slot) => {
    const name = slotName(secure, slot);
    const token = await read(jar.get(name)?.value, name);
    const account = token && typeof token.sub === 'string' ? { sub: token.sub, org: String(token.org), email: String(token.email), pw: String(token.pw ?? '') } : null;
    return { name, secure, account };
  }));
}

export async function savedAccounts(): Promise<SavedAccount[]> {
  const found = (await slots()).flatMap(({ account }) => account ? [account] : []);
  return found.filter((account, index) => found.findIndex(({ sub }) => sub === account.sub) === index);
}

/** False when the device is full and this account is not one of those it holds. */
export async function rememberAccount(account: SavedAccount) {
  const all = await slots();
  const slot = all.find((entry) => entry.account?.sub === account.sub) ?? all.find((entry) => !entry.account);
  if (!slot) return false;
  const value = await encode({ token: { ...account }, secret: secret(), salt: slot.name, maxAge: lifetime });
  (await cookies()).set(slot.name, value, { httpOnly: true, secure: slot.secure, sameSite: 'lax', path: '/', maxAge: lifetime });
  return true;
}

/** Forgets one account, or all of them. */
export async function forgetAccounts(id?: string) {
  const jar = await cookies();
  for (const { name, secure, account } of await slots()) {
    // Expiring keeps the attributes: the browser ignores a `__Host-` cookie sent without them.
    if (id === undefined || account?.sub === id) jar.set(name, '', { httpOnly: true, secure, sameSite: 'lax', path: '/', maxAge: 0 });
  }
}

async function profileOf(id: string, organizationId: string) {
  return runAsOrganization(organizationId, () => prisma.memberProfile.findUnique({
    where: { id },
    select: { id: true, name: true, email: true, removedAt: true, organizationId: true, credential: { select: { passwordHash: true } } }
  }));
}

/** The person behind a remembered account, if it may still be opened. Asked again on every use. */
export async function openSavedAccount(account: SavedAccount) {
  const profile = await profileOf(account.sub, account.org);
  if (!profile || profile.removedAt || profile.organizationId !== account.org) return null;
  if (credentialStamp(profile.credential?.passwordHash) !== account.pw) return null;
  return profile;
}

export async function passwordStampOf(id: string, organizationId: string) {
  return credentialStamp((await profileOf(id, organizationId))?.credential?.passwordHash);
}

/** The session of this browser as its cookie holds it now, including one set a moment ago. */
export async function sessionToken() {
  const [jar, name] = [await cookies(), sessionName(await secureSite())];
  const chunks = jar.getAll().filter((cookie) => cookie.name.startsWith(`${name}.`))
    .sort((a, b) => Number(a.name.slice(name.length + 1)) - Number(b.name.slice(name.length + 1)));
  return read(jar.get(name)?.value || chunks.map(({ value }) => value).join(''), name);
}

/** Keeps the account now signed in, so it can be returned to. */
export async function rememberCurrentSession() {
  const token = await sessionToken();
  if (!token?.sub || token.keep === false) return;
  const org = typeof token.org === 'string' ? token.org : 'arvello';
  // The stamp taken at sign-in: taking it again here would accept a password changed since.
  const pw = typeof token.pw === 'string' ? token.pw : await passwordStampOf(token.sub, org);
  await rememberAccount({ sub: token.sub, org, email: String(token.email ?? ''), pw });
}

/** For an account nobody asked to remember: the session ends when the browser closes. */
export async function endSessionWithBrowser() {
  const [jar, secure] = [await cookies(), await secureSite()];
  const name = sessionName(secure);
  for (const cookie of jar.getAll()) {
    if (cookie.name !== name && !cookie.name.startsWith(`${name}.`)) continue;
    if (cookie.value) jar.set(cookie.name, cookie.value, { httpOnly: true, secure, sameSite: 'lax', path: '/' });
  }
}
