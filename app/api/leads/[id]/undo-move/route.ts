import { getCurrentUser } from '../../../../../lib/auth';
import { prisma } from '../../../../../lib/db';
import { createHumanCrmActor } from '../../../../../lib/crm/actor';
import { executeCrmCommand } from '../../../../../lib/crm/commands';
import { readStageUndo } from '../../../../../lib/crm/stage-undo';

/** Thrown to roll the whole undo back when anything changed since the move. */
class UndoRefused extends Error {}

function expect(count: number, ids: string[]) {
  if (count !== ids.length) throw new UndoRefused();
}

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return Response.json({ error: 'Não autorizado.' }, { status: 401 });

  const { id } = await params;
  const body = await request.json().catch(() => null) as { token?: unknown } | null;
  const undo = readStageUndo(body?.token);
  if (!undo || undo.leadId !== id || undo.actorId !== user.id) {
    return Response.json({ error: 'Não dá mais para desfazer esta mudança.' }, { status: 400 });
  }

  try {
    const lead = await executeCrmCommand(prisma, createHumanCrmActor(user.id), async (tx) => {
      await tx.$queryRaw`
        WITH lead_lock AS MATERIALIZED (
          SELECT pg_advisory_xact_lock(hashtextextended(${id}, 0))
        )
        SELECT TRUE AS locked FROM lead_lock
      `;
      const { previous } = undo;
      const restored = await tx.lead.updateMany({
        where: { id, version: undo.version },
        data: {
          stage: previous.stage,
          stageEnteredAt: new Date(previous.stageEnteredAt),
          meetingAt: previous.meetingAt ? new Date(previous.meetingAt) : null,
          postFollowUpAt: previous.postFollowUpAt ? new Date(previous.postFollowUpAt) : null,
          discardedAt: previous.discardedAt ? new Date(previous.discardedAt) : null,
          version: { increment: 1 }
        }
      });
      if (restored.count !== 1) throw new UndoRefused();
      expect((await tx.stageHistory.deleteMany({ where: { id: { in: [undo.historyId] }, leadId: id } })).count, [undo.historyId]);
      expect((await tx.activity.deleteMany({ where: { id: { in: undo.activityIds }, leadId: id } })).count, undo.activityIds);
      expect((await tx.followUp.deleteMany({ where: { id: { in: undo.createdFollowUpIds }, leadId: id, state: 'PENDING' } })).count, undo.createdFollowUpIds);
      expect((await tx.followUp.updateMany({
        where: { id: { in: undo.cancelledFollowUpIds }, leadId: id, state: 'CANCELLED' },
        data: { state: 'PENDING', cancelledAt: null, cancelledById: null }
      })).count, undo.cancelledFollowUpIds);
      return tx.lead.findUniqueOrThrow({ where: { id } });
    });
    return Response.json({ lead });
  } catch (error) {
    if (!(error instanceof UndoRefused)) throw error;
    return Response.json({ error: 'Não desfiz: a empresa mudou depois disso. Confira a etapa atual.' }, { status: 409 });
  }
}
