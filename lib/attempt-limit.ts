import { createHmac } from 'node:crypto';
import { isIP } from 'node:net';

import { prisma } from './db';

/** `max` attempts inside `windowMs`; the one that reaches `max` closes the door for a whole `windowMs`. */
export type AttemptRule = { scope: string; max: number; windowMs: number };

const keyOf = (scope: string, identifier: string) =>
  `${scope}:${createHmac('sha256', process.env.AUTH_SECRET ?? '').update(identifier).digest('base64url')}`;

/**
 * Counts one attempt before it is made, so simultaneous ones cannot all slip through.
 * False means blocked. The count lives in the database and holds for every server.
 */
export async function takeAttempt({ scope, max, windowMs }: AttemptRule, identifier: string) {
  const key = keyOf(scope, identifier);
  const now = Date.now();
  const expiresAt = new Date(now + windowMs);
  await prisma.attemptLimit.deleteMany({ where: { expiresAt: { lte: new Date(now) } } });
  await prisma.attemptLimit.createMany({ data: [{ key, expiresAt }], skipDuplicates: true });
  const taken = await prisma.attemptLimit.updateMany({ where: { key, attempts: { lt: max } }, data: { attempts: { increment: 1 } } });
  if (!taken.count) return false;
  await prisma.attemptLimit.updateMany({ where: { key, attempts: { gte: max } }, data: { expiresAt } });
  return true;
}

/** Forgets everything counted for this identifier. */
export async function clearAttempts({ scope }: AttemptRule, identifier: string) {
  await prisma.attemptLimit.deleteMany({ where: { key: keyOf(scope, identifier) } });
}

/** Gives back one attempt that turned out to be legitimate. */
export async function returnAttempt({ scope }: AttemptRule, identifier: string) {
  await prisma.attemptLimit.updateMany({ where: { key: keyOf(scope, identifier), attempts: { gt: 0 } }, data: { attempts: { decrement: 1 } } });
}

/**
 * Where a request came from, as Vercel saw it: it overwrites these headers, so the client cannot
 * choose them. Anywhere else they mean nothing and every request shares one origin.
 */
export function requestOrigin(headers: Headers) {
  if (!process.env.VERCEL) return 'unknown';
  const value = (headers.get('x-vercel-forwarded-for') ?? headers.get('x-forwarded-for') ?? '').split(',')[0].trim();
  if (isIP(value) === 4) return value;
  if (isIP(value) !== 6) return 'unknown';
  // One connection usually owns a whole /64, so its addresses are one origin.
  const [head, tail = ''] = value.toLowerCase().split('::');
  const before = head ? head.split(':') : [];
  const after = tail ? tail.split(':') : [];
  const groups = value.includes('::') ? [...before, ...Array(Math.max(0, 8 - before.length - after.length)).fill('0'), ...after] : before;
  return groups.slice(0, 4).map((group) => Number.parseInt(group, 16).toString(16)).join(':');
}
