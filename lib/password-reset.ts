import { createHash, randomBytes } from 'node:crypto';

import { clearAttempts, requestOrigin, takeAttempt } from './attempt-limit';
import { prisma, unscopedPrisma } from './db';
import { emailSettings, sendEmail } from './email';
import { passwordChangedEmail, resetEmail } from './email-messages';
import { LOGIN_ACCOUNT } from './login';
import { storePassword } from './member-credentials';
import { hashPassword } from './password';
import { passwordRules } from './signup';
import { runAsOrganization } from './tenant';

const VALID_FOR = 30 * 60_000;
const FIFTEEN_MINUTES = 15 * 60_000;
/*
 * Three links in a quarter of an hour, then silence. The last one sent stays valid for longer than
 * the silence, so asking over and over for someone else never leaves them without a working link.
 */
const PER_ADDRESS = { scope: 'reset-account', max: 3, windowMs: FIFTEEN_MINUTES };
const PER_ORIGIN = { scope: 'reset-origin', max: 10, windowMs: FIFTEEN_MINUTES };

const normalize = (email: string) => email.trim().toLowerCase();
const hashOf = (code: string) => createHash('sha256').update(code).digest('base64url');

/** Counted the same way whether or not the address has an account. */
export async function allowResetRequest(email: string, headers: Headers) {
  const origin = requestOrigin(headers);
  // An origin the host does not name would be one bucket for everybody, closing recovery for all.
  if (origin !== 'unknown' && !await takeAttempt(PER_ORIGIN, origin)) return false;
  return takeAttempt(PER_ADDRESS, normalize(email));
}

/** Everything that depends on the account. Runs after the answer has gone, and never fails out loud. */
export async function sendResetLink(email: string) {
  try {
    const settings = emailSettings();
    if (!settings) return;
    // Only accounts with a password of their own: those kept in environment variables are not here.
    const credential = await unscopedPrisma.memberCredential.findUnique({
      where: { email: normalize(email) },
      select: { email: true, memberId: true, member: { select: { organizationId: true, removedAt: true } } }
    });
    if (!credential || credential.member.removedAt) return;

    const code = randomBytes(32).toString('base64url');
    const data = { tokenHash: hashOf(code), createdAt: new Date(), expiresAt: new Date(Date.now() + VALID_FOR) };
    const { memberId } = credential;
    await runAsOrganization(credential.member.organizationId, () => prisma.passwordReset.upsert({
      where: { memberId }, create: { memberId, ...data }, update: data
    }));
    // In the fragment, which a browser never sends: the code stays out of every server log.
    await sendEmail(resetEmail(credential.email, `${settings.appUrl}/redefinir-senha#${code}`));
  } catch {
    console.error('[password] the recovery e-mail could not be sent');
  }
}

export async function notifyPasswordChanged(email: string) {
  try {
    if (emailSettings()) await sendEmail(passwordChangedEmail(email));
  } catch {
    console.error('[password] the notice of a changed password could not be sent');
  }
}

async function findLink(code: string) {
  if (!emailSettings() || !/^[A-Za-z0-9_-]{43}$/.test(code)) return null;
  const link = await unscopedPrisma.passwordReset.findUnique({
    where: { tokenHash: hashOf(code) },
    select: { memberId: true, tokenHash: true, expiresAt: true, member: { select: { organizationId: true, removedAt: true, credential: { select: { email: true } } } } }
  });
  if (!link?.member.credential || link.member.removedAt || link.expiresAt.getTime() <= Date.now()) return null;
  return { memberId: link.memberId, tokenHash: link.tokenHash, organizationId: link.member.organizationId, email: link.member.credential.email };
}

/** Looking does not spend the link. */
export async function isResetCodeValid(code: string) {
  return Boolean(await findLink(code));
}

/** `later` runs what the person should not wait for. */
export async function resetPassword(code: string, newPassword: string, later: (work: () => Promise<void>) => unknown = (work) => work()) {
  if (!passwordRules.safeParse(newPassword).success) return 'password' as const;
  const link = await findLink(code);
  if (!link) return 'invalid' as const;

  const passwordHash = await hashPassword(newPassword);
  const changed = await runAsOrganization(link.organizationId, () => prisma.$transaction(async (tx) => {
    // Erasing is what spends it: of two submissions at once, only one finds it still there.
    const spent = await tx.passwordReset.deleteMany({ where: { memberId: link.memberId, tokenHash: link.tokenHash, expiresAt: { gt: new Date() } } });
    if (!spent.count) return false;
    await storePassword(tx, { id: link.memberId, email: link.email }, passwordHash);
    return true;
  }));
  if (!changed) return 'invalid' as const;

  await clearAttempts(LOGIN_ACCOUNT, link.email);
  await later(() => notifyPasswordChanged(link.email));
  return 'ok' as const;
}
