import { requestOrigin, returnAttempt, takeAttempt } from '@/lib/attempt-limit';
import { auth } from '@/lib/auth';
import { recordOpening } from '@/lib/proposals/link';
import { linkMissRule } from '@/lib/proposals/public-limits';

export const runtime = 'nodejs';

/**
 * Public: sent by the page while a person is looking at it, so link previews never count. Keeps no
 * address or browser of the visitor, and answers the same whatever happened.
 */
export async function POST(request: Request, { params }: { params: Promise<{ code: string }> }) {
  const origin = requestOrigin(request.headers);
  if (await takeAttempt(linkMissRule, origin)) {
    const { code } = await params;
    const session = await auth();
    await recordOpening(code, session?.user?.organizationId ?? null);
    await returnAttempt(linkMissRule, origin);
  }
  return new Response(null, { status: 204, headers: { 'cache-control': 'private, no-store' } });
}
