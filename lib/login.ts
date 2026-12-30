import { clearAttempts, requestOrigin, returnAttempt, takeAttempt } from './attempt-limit';
import { authenticateMember } from './member-credentials';

const FIFTEEN_MINUTES = 15 * 60_000;
export const LOGIN_ACCOUNT = { scope: 'login-account', max: 5, windowMs: FIFTEEN_MINUTES };
// Far looser than one account: a whole office leaves through the same address.
const ORIGIN = { scope: 'login-origin', max: 50, windowMs: FIFTEEN_MINUTES };

/** The answer never depends on whether the e-mail has an account. */
export async function signInMember(email: string, password: string, headers: Headers) {
  const account = email.trim().toLowerCase();
  const origin = requestOrigin(headers);
  if (!await takeAttempt(ORIGIN, origin)) return { status: 'blocked' as const };
  if (!await takeAttempt(LOGIN_ACCOUNT, account)) {
    await returnAttempt(ORIGIN, origin);
    return { status: 'blocked' as const };
  }

  const member = await authenticateMember(account, password);
  if (!member) return { status: 'invalid' as const };
  await clearAttempts(LOGIN_ACCOUNT, account);
  await returnAttempt(ORIGIN, origin);
  return { status: 'ok' as const, member };
}
