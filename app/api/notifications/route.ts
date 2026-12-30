import { z } from 'zod';

import { getCurrentUser } from '@/lib/auth';
import { prisma } from '@/lib/db';
import { vapidSettings } from '@/lib/push/config';
import { forgetDevice, hasDevice, saveDevice } from '@/lib/push/devices';
import { getPreferences, setPreferences } from '@/lib/push/preferences';
import { subscriptionSchema } from '@/lib/push/subscription';
import { sessionToken } from '@/lib/saved-accounts';

export const dynamic = 'force-dynamic';

/*
 * The notices of the signed-in person. Nothing here names a person: it is always whoever is signed in.
 * The middleware refuses a page of another account.
 */

const noStore = { 'Cache-Control': 'no-store' };
const done = () => new Response(null, { status: 204, headers: noStore });
const fail = (status: number, error: string) => Response.json({ error }, { status, headers: noStore });

async function person() {
  if (!vapidSettings()) return { refusal: fail(404, 'Os avisos não estão ligados neste sistema.') };
  const user = await getCurrentUser();
  return user ? { user } : { refusal: fail(401, 'Entre de novo para continuar.') };
}

const body = (request: Request) => request.json().catch(() => null) as Promise<unknown>;

export async function GET() {
  const { user, refusal } = await person();
  if (!user) return refusal;
  return Response.json({ preferences: await getPreferences(user.id), device: await hasDevice(user.id) }, { headers: noStore });
}

const changes = z.strictObject({ followUp: z.boolean(), morning: z.boolean(), darwin: z.boolean() }).partial();

export async function PUT(request: Request) {
  const { user, refusal } = await person();
  if (!user) return refusal;
  const parsed = changes.safeParse(await body(request));
  if (!parsed.success) return fail(400, 'Não entendi o que mudar.');
  await setPreferences(user.id, parsed.data);
  return done();
}

/** Turns this device on for the account in use. */
export async function POST(request: Request) {
  const { user, refusal } = await person();
  if (!user) return refusal;
  const parsed = z.object({ subscription: subscriptionSchema }).safeParse(await body(request));
  if (!parsed.success) return fail(400, 'Este navegador não serve para os avisos.');
  // An account that ends with the browser must not go on showing its notices afterwards.
  if ((await sessionToken())?.keep === false) return fail(409, 'Para receber avisos, este aparelho precisa lembrar a conta. Saia e entre de novo marcando essa opção.');
  const member = await prisma.memberProfile.findUniqueOrThrow({ where: { id: user.id }, select: { id: true, passwordStamp: true } });
  await saveDevice(member, parsed.data.subscription);
  return done();
}

export async function DELETE() {
  const { user, refusal } = await person();
  if (!user) return refusal;
  await forgetDevice(user.id);
  return done();
}
