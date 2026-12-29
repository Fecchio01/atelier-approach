import { getCurrentUser } from '@/lib/auth';
import { createHumanCrmActor } from '@/lib/crm/actor';
import { executeCrmCommand } from '@/lib/crm/commands';
import { ContactError, undoContact } from '@/lib/crm/contact-registration';
import { prisma } from '@/lib/db';

export async function DELETE(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return Response.json({ error: 'Não autorizado.' }, { status: 401 });
  const { id } = await params;

  try {
    return Response.json(await executeCrmCommand(prisma, createHumanCrmActor(user.id), (tx, actor) => undoContact(tx, actor, id)));
  } catch (error) {
    if (error instanceof ContactError) return Response.json({ error: error.message }, { status: error.status });
    throw error;
  }
}
