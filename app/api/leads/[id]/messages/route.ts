import { getCurrentUser } from '@/lib/auth';
import { messagesForLead } from '@/lib/messages/for-lead';
import { canSuggestMessage } from '@/lib/messages/suggest';

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const member = await getCurrentUser();
  if (!member) return Response.json({ error: 'Não autorizado.' }, { status: 401 });
  const templates = await messagesForLead((await params).id, member.name);
  if (!templates) return Response.json({ error: 'Empresa não encontrada.' }, { status: 404 });
  return Response.json({ templates, canSuggest: canSuggestMessage() }, { headers: { 'cache-control': 'private, no-store' } });
}
