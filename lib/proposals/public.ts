/* A public address as the routes without a session see it: the limit first, then the link. */
import { requestOrigin, returnAttempt, takeAttempt } from '../attempt-limit';
import { openProposalLink } from './link';
import { linkMissRule } from './public-limits';

export async function visitProposalLink(code: string, headers: Headers) {
  const origin = requestOrigin(headers);
  if (!await takeAttempt(linkMissRule, origin)) return { status: 'blocked' as const };
  const opened = await openProposalLink(code);
  if (!opened) return { status: 'gone' as const };
  await returnAttempt(linkMissRule, origin);
  return { status: 'open' as const, ...opened };
}

export const goneMessage = 'Este link não está mais disponível.';
export const goneHint = 'Peça um novo link a quem enviou a proposta.';
export const blockedMessage = 'Muitas tentativas. Espere alguns minutos e abra o link de novo.';
