import NextAuth from 'next-auth';
import { NextResponse, type NextFetchEvent, type NextRequest } from 'next/server';

import { accountChangedHeader, accountChangedMessage, accountHeader, publicPageHeader } from '@/lib/account-page';
import authConfig from '@/lib/auth-config';
import { openPath } from '@/lib/push/open';

const { auth } = NextAuth(authConfig);

/*
 * The proposal a customer opens without signing in: these three shapes of address and nothing else.
 * Each takes only its own method, so nothing can be sent to the page (server actions included).
 */
const publicProposal = /^\/p\/[A-Za-z0-9_-]{1,128}(\/pdf|\/aberta)?$/;
/* The page a recovery link opens: it is never kept, indexed, framed or named to another site. */
const resetPage = '/redefinir-senha';
const publicProposalHeaders = {
  'x-robots-tag': 'noindex, nofollow',
  'referrer-policy': 'no-referrer',
  'cache-control': 'private, no-store',
  'x-frame-options': 'DENY',
  'content-security-policy': "frame-ancestors 'none'"
};

const unsafe = (method: string) => !['GET', 'HEAD', 'OPTIONS'].includes(method);
/** Browsers name the site of what they send; scripts that carry their own cookie do not. */
const fromBrowser = (headers: Headers) => headers.has('origin') || headers.has('sec-fetch-site');

const guarded = auth((request) => {
  const { pathname } = request.nextUrl;
  const proposal = publicProposal.exec(pathname);
  if (proposal) {
    const allowed = proposal[1] === '/aberta' ? request.method === 'POST' : request.method === 'GET' || request.method === 'HEAD';
    // The page a customer reads must not say which account is looking, when it is someone of the team.
    const headers = new Headers(request.headers);
    headers.set(publicPageHeader, '1');
    const response = allowed ? NextResponse.next({ request: { headers } }) : new NextResponse(null, { status: 405 });
    for (const [name, value] of Object.entries(publicProposalHeaders)) response.headers.set(name, value);
    return response;
  }
  const isRequiredAuthEndpoint =
    pathname === '/api/auth/csrf' || pathname === '/api/auth/callback/credentials';
  const isPublicCronEndpoint = pathname === '/api/cron/crm-lifecycle'
    || pathname === '/api/cron/follow-up-cadence'
    || pathname === '/api/cron/autonomous-prospecting'
    || pathname === '/api/cron/autonomous-prospecting-retry'
    || pathname.startsWith('/api/cron/autonomous-prospecting-hour/');
  const isMessagingWebhook = pathname === '/api/webhooks/messaging';
  const isPublicBrandAsset = pathname.startsWith('/brand/');
  const isPublicDarwinAsset = pathname === '/darwin/darwin-v8-mascot.glb';
  const isPublicPwaAsset = pathname === '/manifest.webmanifest'
    || pathname === '/manifest-v7.webmanifest'
    || pathname.startsWith('/icons/');
  // The accounts of this device: reachable signed out, and the route checks every request itself.
  const isDeviceAccounts = pathname === '/api/accounts';
  const isPasswordRecovery = pathname === '/esqueci-a-senha' || pathname === resetPage;
  const reading = !unsafe(request.method);
  // The service worker of the notices, and the screen a tap on one opens: reading only, signed in or not.
  const isNotice = reading && (pathname === '/sw.js' || pathname === openPath);
  const isPublic = isNotice || isPasswordRecovery || pathname === '/login' || pathname === '/cadastro' || pathname.startsWith('/convite/') || isRequiredAuthEndpoint || isPublicCronEndpoint || isMessagingWebhook || isPublicBrandAsset || isPublicDarwinAsset || isPublicPwaAsset;

  // A page drawn for one account never reads or writes in another: all tabs share one cookie, so
  // the page says whose it is and the server compares. A browser that does not say it sends nothing.
  const account = request.auth?.user?.id;
  if (account) {
    const page = request.headers.get(accountHeader);
    const refused = page !== null ? page !== account
      : unsafe(request.method) && !isPublic && !isDeviceAccounts && fromBrowser(request.headers);
    if (refused) {
      return NextResponse.json({ error: accountChangedMessage }, { status: 409, headers: { [accountChangedHeader]: '1', 'cache-control': 'no-store' } });
    }
  }

  if (isPublic || isDeviceAccounts) {
    const response = NextResponse.next();
    if (pathname === resetPage) for (const [name, value] of Object.entries(publicProposalHeaders)) response.headers.set(name, value);
    return response;
  }

  if (request.auth?.user?.id) {
    return NextResponse.next();
  }

  return NextResponse.redirect(new URL('/login', request.url));
});

/*
 * next-auth renews the session cookie on every answer. One that arrives late, asked for before the
 * person switched accounts, would put the previous account back; and it would make an account nobody
 * asked to remember last for a month. So only the opening of a whole page renews it.
 */
function renewOnlyOnNavigation(request: NextRequest & { auth?: { user?: { remember?: boolean } } | null }, response: Response) {
  const navigation = request.method === 'GET' && request.headers.get('sec-fetch-dest') === 'document';
  if (navigation && request.auth?.user?.remember !== false) return response;
  const cookies = response.headers.getSetCookie();
  response.headers.delete('set-cookie');
  for (const cookie of cookies) {
    if (!/^(__Secure-)?authjs\.session-token(\.\d+)?=/.test(cookie)) response.headers.append('set-cookie', cookie);
  }
  return response;
}

export default function middleware(request: NextRequest, event: NextFetchEvent) {
  const run = guarded as unknown as (request: NextRequest, event: NextFetchEvent) => Response | Promise<Response>;
  const result = run(request, event);
  return result instanceof Response ? renewOnlyOnNavigation(request, result) : result.then((response) => renewOnlyOnNavigation(request, response));
}

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|.well-known/workflow/).*)']
};
