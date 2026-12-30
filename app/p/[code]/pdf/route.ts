import { requestOrigin, takeAttempt } from '@/lib/attempt-limit';
import { renderProposalPdf } from '@/lib/proposals/pdf';
import { blockedMessage, goneHint, goneMessage, visitProposalLink } from '@/lib/proposals/public';
import { linkPdfRule } from '@/lib/proposals/public-limits';

export const runtime = 'nodejs';

const refuse = (status: number, message: string) => new Response(message, { status, headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'private, no-store' } });

/** Public: the code in the address is the only key. */
export async function GET(request: Request, { params }: { params: Promise<{ code: string }> }) {
  if (!await takeAttempt(linkPdfRule, requestOrigin(request.headers))) return refuse(429, blockedMessage);
  const visit = await visitProposalLink((await params).code, request.headers);
  if (visit.status === 'blocked') return refuse(429, blockedMessage);
  if (visit.status === 'gone') return refuse(404, `${goneMessage} ${goneHint}`);
  const pdf = await renderProposalPdf(visit.document);
  // Only the seller's name: nothing in the file name identifies the customer or a record.
  const name = `Proposta - ${visit.document.company.name.replace(/[^\p{L}\p{N} ._-]/gu, '').trim().slice(0, 60) || 'comercial'}.pdf`;
  return new Response(pdf as BodyInit, { headers: {
    'content-type': 'application/pdf',
    'content-disposition': `attachment; filename="proposta.pdf"; filename*=UTF-8''${encodeURIComponent(name)}`,
    'cache-control': 'private, no-store'
  } });
}
