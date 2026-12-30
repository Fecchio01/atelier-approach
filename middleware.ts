import NextAuth from 'next-auth';
import { NextResponse } from 'next/server';

import authConfig from '@/lib/auth-config';

const { auth } = NextAuth(authConfig);

/*
 * The proposal a customer opens without signing in: these three shapes of address and nothing else.
 * Each takes only its own method, so nothing can be sent to the page (server actions included).
 */
const publicProposal = /^\/p\/[A-Za-z0-9_-]{1,128}(\/pdf|\/aberta)?$/;
const publicProposalHeaders = {
  'x-robots-tag': 'noindex, nofollow',
  'referrer-policy': 'no-referrer',
  'cache-control': 'private, no-store',
  'x-frame-options': 'DENY',
  'content-security-policy': "frame-ancestors 'none'"
};

export default auth((request) => {
  const { pathname } = request.nextUrl;
  const proposal = publicProposal.exec(pathname);
  if (proposal) {
    const allowed = proposal[1] === '/aberta' ? request.method === 'POST' : request.method === 'GET' || request.method === 'HEAD';
    const response = allowed ? NextResponse.next() : new NextResponse(null, { status: 405 });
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

  if (pathname === '/login' || pathname === '/cadastro' || pathname.startsWith('/convite/') || isRequiredAuthEndpoint || isPublicCronEndpoint || isMessagingWebhook || isPublicBrandAsset || isPublicDarwinAsset || isPublicPwaAsset) {
    return NextResponse.next();
  }

  if (request.auth?.user?.id) {
    return NextResponse.next();
  }

  return NextResponse.redirect(new URL('/login', request.url));
});

export const config = {
  matcher: ['/((?!_next/static|_next/image|favicon.ico|.well-known/workflow/).*)']
};
