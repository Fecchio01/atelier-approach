import { z } from 'zod';

import { getCurrentUser } from '@/lib/auth';
import { messageValues } from '@/lib/messages/for-lead';
import { BODY_MAX } from '@/lib/messages/input';
import { canSuggestMessage, suggestMessage } from '@/lib/messages/suggest';
import { takePaidSearch } from '@/lib/paid-search';

export const maxDuration = 30;

const requestSchema = z.object({ draft: z.string().max(BODY_MAX * 2) });
const failed = 'O Darwin não conseguiu sugerir agora. Seu texto continua como estava.';

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const member = await getCurrentUser();
  if (!member) return Response.json({ error: 'Não autorizado.' }, { status: 401 });
  if (!canSuggestMessage()) return Response.json({ error: 'As sugestões do Darwin não estão ligadas.' }, { status: 404 });
  const body = requestSchema.safeParse(await request.json().catch(() => null));
  if (!body.success) return Response.json({ error: 'A mensagem é muito longa.' }, { status: 400 });
  const found = await messageValues((await params).id, member.name);
  if (!found) return Response.json({ error: 'Empresa não encontrada.' }, { status: 404 });
  if (!await takePaidSearch('message')) {
    return Response.json({ error: 'O limite diário de sugestões da sua empresa foi atingido. Tente de novo amanhã.' }, { status: 429 });
  }
  try {
    return Response.json({ text: await suggestMessage(found.values, body.data.draft) });
  } catch {
    console.warn('[messages] Could not suggest a message.');
    return Response.json({ error: failed }, { status: 502 });
  }
}
