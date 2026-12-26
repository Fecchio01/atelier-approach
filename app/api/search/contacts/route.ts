import { z } from 'zod';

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

/** Reads the official sites of one result page; a search with thousands of companies cannot read them all at once. */
export async function POST(request: Request) {
  if (!await getCurrentUser()) return Response.json({ error: 'Não autorizado.' }, { status: 401 });
  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: 'Dados inválidos.' }, { status: 400 });
  return Response.json({ businesses: await addSiteContacts(parsed.data.businesses as ExternalBusiness[], 9_000) }, { headers: { 'Cache-Control': 'private, no-store' } });
}
