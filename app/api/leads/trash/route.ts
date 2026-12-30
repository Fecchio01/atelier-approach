import { getCurrentUser } from '../../../../lib/auth';
import { canManage, forbiddenMessage } from '../../../../lib/roles';
import { eraseCompanies } from '../../../../lib/erase-companies';

export async function DELETE() {
  const user = await getCurrentUser();
  if (!user) return Response.json({ error: 'Não autorizado.' }, { status: 401 });
  if (!canManage(user)) return Response.json({ error: forbiddenMessage }, { status: 403 });

  return Response.json({ deletedCount: await eraseCompanies({ stage: 'DISCARDED' }) });
}
