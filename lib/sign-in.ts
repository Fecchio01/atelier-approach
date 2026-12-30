import { signIn } from './auth';
import { forgetDevice } from './push/devices';
import { endSessionWithBrowser, forgetAccounts, maxSavedAccounts, rememberCurrentSession, savedAccounts, sessionToken } from './saved-accounts';

/** Whether the device can remember this e-mail: it holds fewer than the limit, or holds it already. */
export async function hasRoomFor(email: string) {
  // Whoever is signed in takes a place first.
  await rememberCurrentSession();
  const saved = await savedAccounts();
  return saved.length < maxSavedAccounts || saved.some((account) => account.email.toLowerCase() === email.trim().toLowerCase());
}

/** Signs in with e-mail and password, keeping the account signed in before. A wrong password throws. */
export async function enterAccount(email: string, password: string, keep: boolean) {
  await rememberCurrentSession();
  await signIn('credentials', { email, password, keep: keep ? '1' : '0', redirect: false });
  if (keep) return rememberCurrentSession();
  const token = await sessionToken();
  if (token?.sub) {
    await forgetAccounts(token.sub);
    await forgetDevice(token.sub);
  }
  await endSessionWithBrowser();
}
