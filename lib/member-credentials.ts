import type { Prisma } from '@prisma/client';

import { clearAttempts, takeAttempt } from './attempt-limit';
import { credentialStamp } from './credential-stamp';
import { prisma, unscopedPrisma } from './db';
import { authenticateInternalUser } from './internal-auth';
import { hashPassword, verifyPassword } from './password';
import { PRIMARY_ORGANIZATION_ID } from './tenant';

// Checked when there is no stored password, so the answer takes as long as for a real account.
let decoyHash: Promise<string> | undefined;

export async function authenticateMember(email: string, password: string) {
  const normalizedEmail = email.trim().toLowerCase();
  const credential = await prisma.memberCredential.findUnique({
    where: { email: normalizedEmail },
    include: { member: true }
  });

  if (credential) {
    if (!await verifyPassword(password, credential.passwordHash)) return null;
    if (credential.member.removedAt) return null;
    return { id: credential.member.id, name: credential.member.name, email: credential.member.email, organizationId: credential.member.organizationId, pw: credentialStamp(credential.passwordHash) };
  }

  await verifyPassword(password, await (decoyHash ??= hashPassword('no-account-has-this-password')));
  const legacy = authenticateInternalUser(normalizedEmail, password);
  if (!legacy) return null;
  const profile = await unscopedPrisma.memberProfile.findUnique({ where: { id: legacy.id }, select: { removedAt: true } });
  if (profile?.removedAt) return null;
  return { ...legacy, organizationId: PRIMARY_ORGANIZATION_ID, pw: '' };
}

export async function changeMemberPassword(member: { id: string; email: string }, currentPassword: string, newPassword: string) {
  const credential = await prisma.memberCredential.findUnique({ where: { memberId: member.id } });
  if (credential) {
    if (!await verifyPassword(currentPassword, credential.passwordHash)) return false;
  } else {
    const legacyMember = authenticateInternalUser(member.email, currentPassword);
    if (legacyMember?.id !== member.id) return false;
  }

  const passwordHash = await hashPassword(newPassword);
  await prisma.$transaction((tx) => storePassword(tx, member, passwordHash));
  return true;
}

const CHANGE = { scope: 'password-change', max: 5, windowMs: 15 * 60_000 };

/** Changing it while signed in: guessing the current one is limited like signing in. */
export async function changeOwnPassword(member: { id: string; email: string }, currentPassword: string, newPassword: string) {
  if (!await takeAttempt(CHANGE, member.id)) return 'blocked' as const;
  if (!await changeMemberPassword(member, currentPassword, newPassword)) return 'current' as const;
  await clearAttempts(CHANGE, member.id);
  return 'ok' as const;
}

/**
 * The one way a password is replaced. Marking the profile ends every session opened with another
 * one (`getCurrentUser`), and a recovery link asked for before stops working.
 */
export async function storePassword(tx: Prisma.TransactionClient, member: { id: string; email: string }, passwordHash: string) {
  await tx.memberCredential.upsert({
    where: { memberId: member.id },
    create: { memberId: member.id, email: member.email.toLowerCase(), passwordHash },
    update: { passwordHash }
  });
  await tx.memberProfile.update({ where: { id: member.id }, data: { passwordStamp: credentialStamp(passwordHash) } });
  await tx.passwordReset.deleteMany({ where: { memberId: member.id } });
  // No device goes on receiving notices opened with the old password.
  await tx.pushSubscription.deleteMany({ where: { memberId: member.id } });
}
