import { randomBytes, randomUUID } from 'node:crypto';
import { z } from 'zod';

import { prisma, unscopedPrisma } from './db';
import { hashPassword } from './password';
import { runAsOrganization } from './tenant';

export const signupSchema = z.object({
  name: z.string().trim().min(2).max(80),
  email: z.string().trim().toLowerCase().email().max(160),
  password: z.string().min(8).max(128)
});

export type SignupError = 'invalid' | 'email' | 'invite';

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
export async function registerMember(input: unknown, inviteToken?: string): Promise<{ error: SignupError } | { error?: undefined; email: string; password: string }> {
  const parsed = signupSchema.safeParse(input);
  if (!parsed.success) return { error: 'invalid' };
  const { name, email, password } = parsed.data;
  if (await emailIsTaken(email)) return { error: 'email' };

  const invited = inviteToken ? await prisma.organization.findUnique({ where: { inviteToken }, select: { id: true } }) : null;
  if (inviteToken && !invited) return { error: 'invite' };

  const organizationId = invited?.id ?? (await prisma.organization.create({
    data: { name: `Empresa de ${name}`.slice(0, 80), inviteToken: newInviteToken() },
    select: { id: true }
  })).id;

  const passwordHash = await hashPassword(password);
  await runAsOrganization(organizationId, () => prisma.memberProfile.create({
    data: {
      id: `member-${randomUUID()}`, name, email, role: invited ? 'SELLER' : 'OWNER',
      credential: { create: { email, passwordHash } }
    }
  }));
  return { email, password };
}
