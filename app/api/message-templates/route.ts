import { getCurrentUser } from '@/lib/auth';
import { templateSchema } from '@/lib/messages/input';
import { createMessageTemplate } from '@/lib/messages/templates';
import { canManage, forbiddenMessage } from '@/lib/roles';

export async function POST(request: Request) {
  const member = await getCurrentUser();
  if (!member) return Response.json({ error: 'Não autorizado.' }, { status: 401 });
  if (!canManage(member)) return Response.json({ error: forbiddenMessage }, { status: 403 });
  const body = templateSchema.safeParse(await request.json().catch(() => null));
  if (!body.success) return Response.json({ error: body.error.issues[0]?.message ?? 'Confira os campos.' }, { status: 400 });
  const template = await createMessageTemplate(body.data, member.id);
  if (!template) return Response.json({ error: 'A empresa chegou ao limite de mensagens. Edite uma que já existe.' }, { status: 409 });
  return Response.json({ template }, { status: 201 });
}
