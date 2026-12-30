import { z } from 'zod';

import { takeAttempt, type AttemptRule } from '@/lib/attempt-limit';
import { getCurrentUser } from '@/lib/auth';
import type { ExternalBusiness } from '@/lib/osm';
import { addSiteContacts } from '@/lib/site-contacts';

export const runtime = 'nodejs';
export const maxDuration = 30;

const text = z.string().max(600).nullish();
const bodySchema = z.object({
  businesses: z.array(z.object({
    osmId: z.string().min(1).max(200), name: z.string().min(1).max(300), website: text, phone: text, whatsapp: text, instagram: text,
    address: text, category: text, imageUrl: text, latitude: z.number().nullish(), longitude: z.number().nullish(), source: text
  }).passthrough()).max(30)
});

// One call per page of results, far above what a person turns in ten minutes.
const PAGE_READS: AttemptRule = { scope: 'site-contacts', max: 60, windowMs: 10 * 60_000 };

/** Reads the official sites of one result page; a search with thousands of companies cannot read them all at once. */
export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return Response.json({ error: 'Não autorizado.' }, { status: 401 });
  // The screen keeps what the search already showed when this is refused.
  if (!await takeAttempt(PAGE_READS, user.id)) return Response.json({ error: 'Muitas consultas em pouco tempo. Aguarde alguns minutos.' }, { status: 429 });
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: 'Dados inválidos.' }, { status: 400 });
  return Response.json({ businesses: await addSiteContacts(parsed.data.businesses as ExternalBusiness[], 9_000) }, { headers: { 'Cache-Control': 'private, no-store' } });
}
