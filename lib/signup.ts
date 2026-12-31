import { randomBytes, randomUUID } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { z } from 'zod';

import { takeAttempt } from './attempt-limit';
import { prisma, unscopedPrisma } from './db';
import { hashPassword } from './password';
import { runAsOrganization } from './tenant';

export const passwordRules = z.string().min(8).max(128);

export const signupSchema = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.string().trim().toLowerCase().email().max(160),
  password: passwordRules
});

export type SignupError = 'invalid' | 'email' | 'invite' | 'limit';

// Enough for a team joining on the same day from one office.
const SIGNUPS_PER_ORIGIN = { scope: 'signup-origin', max: 20, windowMs: 60 * 60_000 };

export function newInviteToken() {
  return randomBytes(18).toString('base64url');
}

async function emailIsTaken(email: string) {
  // The original logins live in environment variables; nobody else may claim those addresses.
  const reserved = [process.env.AUTH_INTERNAL_EMAIL, process.env.AUTH_INTERNAL_SECONDARY_EMAIL]
    .some((value) => value?.trim().toLowerCase() === email);
  if (reserved) return true;
  const [credential, profile] = await Promise.all([
    unscopedPrisma.memberCredential.findUnique({ where: { email }, select: { id: true } }),
    unscopedPrisma.memberProfile.findFirst({ where: { email: { equals: email, mode: 'insensitive' } }, select: { id: true } })
  ]);
  return Boolean(credential || profile);
}

/** Without an invite the person founds a company; with one they join it as a seller. */
export async function registerMember(input: unknown, inviteToken?: string, origin = 'unknown'): Promise<{ error: SignupError } | { error?: undefined; email: string; password: string }> {
  const parsed = signupSchema.safeParse(input);
  if (!parsed.success) return { error: 'invalid' };
  const { name, email, password } = parsed.data;
  // Counted before looking up the e-mail, so the answer cannot be used to test a list of addresses.
  if (!await takeAttempt(SIGNUPS_PER_ORIGIN, origin)) return { error: 'limit' };
  if (await emailIsTaken(email)) return { error: 'email' };

  const invited = inviteToken ? await prisma.organization.findUnique({ where: { inviteToken }, select: { id: true } }) : null;
  if (inviteToken && !invited) return { error: 'invite' };

  const passwordHash = await hashPassword(password);
  const organizationId = invited?.id ?? randomUUID();
  try {
    // One transaction: a failure leaves neither a company without an owner nor half an account.
    await runAsOrganization(organizationId, () => prisma.$transaction(async (tx) => {
      if (!invited) await tx.organization.create({ data: { id: organizationId, name: `Empresa de ${name}`.slice(0, 80), inviteToken: newInviteToken() } });
      await tx.memberProfile.create({
        data: {
          id: `member-${randomUUID()}`, name, email, role: invited ? 'SELLER' : 'OWNER',
          credential: { create: { email, passwordHash } }
        }
      });
    }));
  } catch (error) {
    // Someone else took the address between the check and the write.
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') return { error: 'email' };
    throw error;
  }
  return { email, password };
}
