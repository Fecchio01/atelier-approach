import { z } from 'zod';

import { getCurrentUser } from '@/lib/auth';
import { templateSchema } from '@/lib/messages/input';
import { changeMessageTemplate } from '@/lib/messages/templates';
import { canManage, forbiddenMessage } from '@/lib/roles';

const changeSchema = z.union([z.object({ archived: z.boolean() }).strict(), templateSchema]);

export async function PATCH(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const member = await getCurrentUser();
  if (!member) return Response.json({ error: 'Não autorizado.' }, { status: 401 });
  if (!canManage(member)) return Response.json({ error: forbiddenMessage }, { status: 403 });
  const raw = await request.json().catch(() => null);
  const body = changeSchema.safeParse(raw);
  if (!body.success) {
    const fields = templateSchema.safeParse(raw);
    return Response.json({ error: fields.error?.issues[0]?.message ?? 'Confira os campos.' }, { status: 400 });
  }
  const template = await changeMessageTemplate((await params).id, body.data, member.id);
  if (!template) return Response.json({ error: 'Mensagem não encontrada.' }, { status: 404 });
  return Response.json({ template });
}
