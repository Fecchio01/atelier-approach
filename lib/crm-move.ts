import { normalizeFunnelStage } from './funnel';

export type MovePlan = 'none' | 'move' | 'sale' | 'meeting';

/** A sale needs its values and a meeting its date: those open the company card instead of moving. */
export function planMove(from: string, to: string): MovePlan {
  if (normalizeFunnelStage(from) === to) return 'none';
  if (to === 'WON') return 'sale';
  return to === 'MEETING' ? 'meeting' : 'move';
}

/** Pixels to scroll per frame when the pointer is near, or past, one of the two edges. */
export function edgeScrollStep(position: number, start: number, end: number, zone = 64, max = 18) {
  const depth = (distance: number) => Math.min(1, Math.max(0, (zone - distance) / zone));
  return Math.round(max * (depth(end - position) - depth(position - start)));
}
