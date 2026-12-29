import { getCurrentUser } from '@/lib/auth';
import { prisma } from '@/lib/db';

// Every identifier the system gives a company: the search sources, OpenStreetMap elements and
// clients typed in by hand.
const RESULT_ID = /^(?:(?:overture|fsq|apify)\/\S.{0,199}|(?:node|way|relation)\/\d{1,200}|manual:[0-9a-f-]{36})$/;

type DismissalBody = {
  osmId?: unknown;
};

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return new Response(null, { status: 401 });

  let body: DismissalBody;
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: 'Identificador da empresa inválido.' }, { status: 400 });
  }

  const osmId = typeof body?.osmId === 'string' ? body.osmId.trim() : '';
  if (!RESULT_ID.test(osmId)) {
    return Response.json({ error: 'Identificador da empresa inválido.' }, { status: 400 });
  }

  await prisma.researchDismissal.upsert({
    where: { ownerId_osmId: { ownerId: user.id, osmId } },
    create: { ownerId: user.id, osmId },
    update: {}
  });

  return new Response(null, { status: 204 });
}
