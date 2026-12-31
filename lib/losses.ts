// Pure: how the discards of a period add up to losses. Database reads live in loss-data.
import { discardReasonLabels, discardReasons, isDiscardReason, type DiscardReason } from './discard-reasons';

export type DiscardLine = { leadId: string; company: string; reason: string | null; note: string | null; createdAt: Date };
export type Recovery = { leadId: string; createdAt: Date };

/** `NONE` is an automatic discard, or one registered without saying why. */
export type LossReason = DiscardReason | 'NONE';
export type Losses = {
  total: number;
  /** Largest first; the ones without a reason always last. */
  reasons: { reason: LossReason; label: string; count: number; percent: number }[];
  otherNotes: { company: string; note: string; createdAt: Date }[];
};

export const noReasonLabel = 'Sem motivo informado';

/**
 * One loss per company, taken from its latest discard of the period. A company that left the trash
 * after that, still inside the period, is not a loss.
 */
export function summarizeLosses(discards: DiscardLine[], recoveries: Recovery[]): Losses {
  const latest = new Map<string, DiscardLine>();
  for (const line of discards) {
    const previous = latest.get(line.leadId);
    if (!previous || line.createdAt > previous.createdAt) latest.set(line.leadId, line);
  }
  for (const recovery of recoveries) {
    const line = latest.get(recovery.leadId);
    if (line && recovery.createdAt >= line.createdAt) latest.delete(recovery.leadId);
  }

  const lost = [...latest.values()].sort((first, second) => second.createdAt.getTime() - first.createdAt.getTime());
  const counts = new Map<LossReason, number>();
  for (const line of lost) {
    const reason = isDiscardReason(line.reason) ? line.reason : 'NONE';
    counts.set(reason, (counts.get(reason) ?? 0) + 1);
  }
  const order = (reason: LossReason) => reason === 'NONE' ? discardReasons.length : discardReasons.indexOf(reason);
  return {
    total: lost.length,
    reasons: [...counts.entries()]
      .sort(([first, a], [second, b]) => Number(first === 'NONE') - Number(second === 'NONE') || b - a || order(first) - order(second))
      .map(([reason, count]) => ({ reason, count, label: reason === 'NONE' ? noReasonLabel : discardReasonLabels[reason], percent: Math.round(count / lost.length * 1000) / 10 })),
    otherNotes: lost.filter((line) => line.reason === 'OTHER' && line.note?.trim())
      .map((line) => ({ company: line.company, note: line.note!.trim(), createdAt: line.createdAt }))
  };
}
