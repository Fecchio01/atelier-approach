import { randomBytes } from 'node:crypto';
import { cookies, headers } from 'next/headers';

import { prisma, unscopedPrisma } from '../db';
import type { PushSubscriptionInput } from './subscription';

export const maxDevicesPerPerson = 5;
// The longest a browser keeps a cookie.
const lifetime = 400 * 24 * 60 * 60;

/*
 * The browser gives one address for every account it holds. To stop the notices of an account when it
 * leaves this device, the server has to know which device is asking: a random id in a cookie the page
 * cannot read, so signing out works even without a script.
 */
async function deviceCookie() {
  const secure = (await headers()).get('x-forwarded-proto')?.split(',')[0] === 'https';
  return { secure, name: `${secure ? '__Host-' : ''}arvello.device` };
}

export async function currentDeviceId() {
  const value = (await cookies()).get((await deviceCookie()).name)?.value;
  return value && /^[A-Za-z0-9_-]{22}$/.test(value) ? value : null;
}

async function rememberDevice() {
  const id = await currentDeviceId() ?? randomBytes(16).toString('base64url');
  const { name, secure } = await deviceCookie();
  (await cookies()).set(name, id, { httpOnly: true, secure, sameSite: 'lax', path: '/', maxAge: lifetime });
  return id;
}

/** Turns this device on for the signed-in person, or refreshes it. */
export async function saveDevice(member: { id: string; passwordStamp: string | null }, { endpoint, keys }: PushSubscriptionInput) {
  const deviceId = await rememberDevice();
  const data = { endpoint, p256dh: keys.p256dh, auth: keys.auth };
  // The same address under another id is this browser before it lost its cookie.
  await unscopedPrisma.pushSubscription.deleteMany({ where: { endpoint, deviceId: { not: deviceId } } });
  // The browser changed its address: the other accounts of this device follow it.
  await unscopedPrisma.pushSubscription.updateMany({ where: { deviceId }, data });
  await prisma.pushSubscription.upsert({
    where: { memberId_deviceId: { memberId: member.id, deviceId } },
    create: { memberId: member.id, deviceId, passwordStamp: member.passwordStamp, ...data },
    update: { passwordStamp: member.passwordStamp, seenAt: new Date(), ...data }
  });
  const extra = await prisma.pushSubscription.findMany({
    where: { memberId: member.id }, orderBy: [{ seenAt: 'desc' }, { createdAt: 'desc' }], skip: maxDevicesPerPerson, select: { deviceId: true }
  });
  if (extra.length) await prisma.pushSubscription.deleteMany({ where: { memberId: member.id, deviceId: { in: extra.map((row) => row.deviceId) } } });
}

/**
 * Stops the notices on this device: of one account, or of all of them when none is named.
 * The accounts may belong to other companies; the id of the device is what limits the query.
 */
export async function forgetDevice(memberId?: string) {
  const deviceId = await currentDeviceId();
  if (!deviceId || memberId === '') return;
  await unscopedPrisma.pushSubscription.deleteMany({ where: { deviceId, ...(memberId ? { memberId } : {}) } });
}

export async function hasDevice(memberId: string) {
  const deviceId = await currentDeviceId();
  return Boolean(deviceId && await prisma.pushSubscription.findFirst({ where: { memberId, deviceId }, select: { deviceId: true } }));
}
