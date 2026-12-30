import { getCurrentUser } from '@/lib/auth';
import { createProposalLink, disableProposalLink, restoreProposalLink } from '@/lib/proposals/link';
import { ProposalError } from '@/lib/proposals/service';

export const runtime = 'nodejs';

type Context = { params: Promise<{ id: string; versionId: string }> };
type Change = (target: { leadId: string; versionId: string }, userId: string) => Promise<unknown>;

async function change({ params }: Context, work: Change) {
  const user = await getCurrentUser();
  if (!user) return Response.json({ error: 'Não autorizado.' }, { status: 401 });
  const { id, versionId } = await params;
  try {
    return Response.json({ link: await work({ leadId: id, versionId }, user.id) ?? null }, { headers: { 'cache-control': 'private, no-store' } });
  } catch (error) {
    if (error instanceof ProposalError) return Response.json({ error: error.message }, { status: 409 });
    console.error('proposal link', error);
    return Response.json({ error: 'Não foi possível concluir agora. Tente de novo.' }, { status: 500 });
  }
}

/** Makes the public address, or returns the one already open. */
export async function POST(_request: Request, context: Context) {
  return change(context, createProposalLink);
}
export async function DELETE(_request: Request, context: Context) {
  return change(context, disableProposalLink);
}
/** "Desfazer" of turning it off. */
export async function PATCH(_request: Request, context: Context) {
  return change(context, restoreProposalLink);
}
