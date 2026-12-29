import { getCurrentUser } from '@/lib/auth';
import { getCompanyBrand } from '@/lib/company-brand';

export const dynamic = 'force-dynamic';

/** Only the logo of the signed-in person's company; the version is a hash of the image itself. */
export async function GET(_request: Request, { params }: { params: Promise<{ version: string }> }) {
  const [{ version }, user] = await Promise.all([params, getCurrentUser()]);
  const logo = user ? (await getCompanyBrand()).logo : null;
  if (!logo || logo.version !== version) return new Response(null, { status: 404, headers: { 'Cache-Control': 'no-store' } });

  return new Response(new Uint8Array(logo.bytes), {
    headers: {
      'Cache-Control': 'private, max-age=31536000, immutable',
      'Content-Length': String(logo.bytes.length),
      'Content-Type': logo.contentType,
      'X-Content-Type-Options': 'nosniff'
    }
  });
}
