import { CadenceStatus, type Prisma } from '@prisma/client';

import { cadencePolicy, getCadenceDueAt } from '@/lib/agents/specialists/follow-up';

/** What happens to an enrollment once its current step is done. */
export function nextCadenceStep(cadence: { attempt: number }, now: Date): Prisma.CadenceEnrollmentUpdateInput {
  return cadence.attempt >= cadencePolicy.maxAttempts
    ? { status: CadenceStatus.COMPLETED, activeTaskId: null, pauseReason: null, lastActivityAt: now }
    : { status: CadenceStatus.ACTIVE, activeTaskId: null, pauseReason: null, lastActivityAt: now, nextDueAt: getCadenceDueAt(now, cadencePolicy.nextBusinessDays) };
}

/** Moves a cadence along when the task it was waiting for is completed or cancelled. */
export async function settleCadenceTask(
  tx: Prisma.TransactionClient,
  task: { id: string; effectKey: string | null },
  action: 'COMPLETE' | 'CANCEL',
  now: Date
) {
  const cadenceId = task.effectKey?.match(/^cadence:([^:]+):\d+$/)?.[1];
  if (!cadenceId) return;
  const cadence = await tx.cadenceEnrollment.findUnique({ where: { id: cadenceId } });
  if (cadence?.status !== CadenceStatus.WAITING_HUMAN || cadence.activeTaskId !== task.id) return;
  await tx.cadenceEnrollment.update({ where: { id: cadence.id }, data: action === 'COMPLETE'
    ? nextCadenceStep(cadence, now)
    : { status: CadenceStatus.PAUSED, activeTaskId: null, pauseReason: 'A ação humana da cadência foi cancelada.' } });
}
