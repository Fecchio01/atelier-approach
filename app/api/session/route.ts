import { getCurrentUser } from '@/lib/auth';

/** Tells an open page whether the person still has access. */
export async function GET() {
  const user = await getCurrentUser();
  return new Response(null, { status: user ? 204 : 401, headers: { 'Cache-Control': 'no-store' } });
}
