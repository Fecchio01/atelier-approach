import { createHmac, timingSafeEqual } from 'node:crypto';
import type { LeadStage } from '@prisma/client';

/**
 * Everything one stage change wrote, so it can be taken back without leaving history, approaches or
 * returns behind. It travels to the browser and back, so it is signed.
 */
export type StageUndo = {
  leadId: string;
  actorId: string;
  /** Version of the company right after the move: any later change forbids undoing. */
  version: number;
  expiresAt: number;
  previous: { stage: LeadStage; stageEnteredAt: string; meetingAt: string | null; postFollowUpAt: string | null; discardedAt: string | null };
  historyId: string;
  activityIds: string[];
  createdFollowUpIds: string[];
  cancelledFollowUpIds: string[];
};

export const stageUndoLifetimeMs = 10 * 60 * 1000;

function signature(body: string) {
  const secret = process.env.AUTH_SECRET;
  return secret ? createHmac('sha256', secret).update(`stage-undo:${body}`).digest('base64url') : null;
}

export function signStageUndo(undo: StageUndo): string | undefined {
  const body = Buffer.from(JSON.stringify(undo)).toString('base64url');
  const mac = signature(body);
  return mac ? `${body}.${mac}` : undefined;
}

export function readStageUndo(token: unknown, now = Date.now()): StageUndo | null {
  if (typeof token !== 'string') return null;
  const [body, mac, extra] = token.split('.');
  const expected = body ? signature(body) : null;
  if (!expected || !mac || extra !== undefined) return null;
  const given = Buffer.from(mac);
  if (given.length !== Buffer.byteLength(expected) || !timingSafeEqual(given, Buffer.from(expected))) return null;
  const undo = JSON.parse(Buffer.from(body, 'base64url').toString()) as StageUndo;
  return undo.expiresAt > now ? undo : null;
}
