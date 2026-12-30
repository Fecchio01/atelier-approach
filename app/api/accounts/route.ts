import { getCurrentUser, signIn, signOut } from '@/lib/auth';
import { deviceAccounts, pageAccount } from '@/lib/device-accounts';
import { forgetDevice } from '@/lib/push/devices';
import { targetPath } from '@/lib/push/open';
import { forgetAccounts, maxSavedAccounts, openSavedAccount, rememberAccount, rememberCurrentSession, savedAccounts, sessionToken } from '@/lib/saved-accounts';

export const dynamic = 'force-dynamic';

const noStore = { 'Cache-Control': 'no-store' };
// 303: the browser opens a new document, so nothing of the previous account stays on screen.
const open = (path: string) => new Response(null, { status: 303, headers: { ...noStore, Location: path } });
const refused = () => new Response(null, { status: 403, headers: noStore });

/** Only a form of this very site. A browser always says where a form it posts comes from. */
function fromThisSite(headers: Headers) {
  const site = headers.get('sec-fetch-site');
  const host = headers.get('x-forwarded-host') ?? headers.get('host');
  const origin = headers.get('origin');
  if (!origin || !host || (site && site !== 'same-origin')) return false;
  try { return new URL(origin).host === host; } catch { return false; }
}

/** What the device remembers, checked now; never a password or a token. */
export async function GET() {
  const user = await getCurrentUser();
  const remembered = Boolean(user) && (await sessionToken())?.keep !== false;
  return Response.json({ accounts: await deviceAccounts(), remembered, max: maxSavedAccounts }, { headers: noStore });
}

/** Switch, add, remove and sign out. Ids only choose among the accounts of this device. */
export async function POST(request: Request) {
  if (!fromThisSite(request.headers)) return refused();
  const form = await request.formData();
  const action = String(form.get('action') ?? '');
  const target = String(form.get('account') ?? '');
  const user = await getCurrentUser();
  const current = await pageAccount();
  // Posted by a page of another account: whatever it meant, it was not meant for this one.
  if (String(form.get('from') ?? '') !== current) return open('/');

  const saved = await savedAccounts();
  const signedOutOrIn = (path: string) => user ? path : path.replace('adicionar=1&', '');

  if (action === 'switch') {
    // Where the notice that led here pointed: one of a few places of this site, never an address.
    const next = targetPath(String(form.get('para') ?? ''), String(form.get('item') ?? ''));
    if (target === current) return open(next);
    const account = saved.find(({ sub }) => sub === target);
    if (!account) return refused();
    await rememberCurrentSession();
    if (!await openSavedAccount(account)) return open(signedOutOrIn('/login?adicionar=1&error=expired'));
    await signIn('remembered', { account: target, redirect: false });
    // Another thirty days from the last use.
    await rememberAccount(account);
    return open(next);
  }

  if (action === 'add') {
    await rememberCurrentSession();
    return open((await savedAccounts()).length >= maxSavedAccounts ? '/login?adicionar=1&error=full' : '/login?adicionar=1');
  }

  if (action === 'remove' && target !== current) {
    if (!saved.some(({ sub }) => sub === target)) return refused();
    await forgetAccounts(target);
    // An account that leaves the device takes its notices with it.
    await forgetDevice(target);
    return open(user ? '/' : '/login');
  }

  if (action === 'signout' || action === 'remove') {
    await forgetAccounts(current);
    await forgetDevice(current);
  } else if (action === 'signout-all') {
    await forgetAccounts();
    await forgetDevice();
  } else return refused();
  // Never on to another account by itself: the entry screen lists what is left, and the person chooses.
  if (current) await signOut({ redirect: false });
  return open('/login');
}
