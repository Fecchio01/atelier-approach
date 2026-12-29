import { getCurrentUser } from '@/lib/auth';
import { getProposalDocument } from '@/lib/proposals/document';
import { renderProposalPdf } from '@/lib/proposals/pdf';

export const runtime = 'nodejs';

export async function GET(_request: Request, { params }: { params: Promise<{ id: string; versionId: string }> }) {
  if (!await getCurrentUser()) return Response.json({ error: 'Não autorizado.' }, { status: 401 });
  const { id, versionId } = await params;
  const document = await getProposalDocument({ versionId, leadId: id });
  if (!document) return Response.json({ error: 'Versão não encontrada.' }, { status: 404 });
  const pdf = await renderProposalPdf(document);
  // "Proposta - Padaria Santa Rosa - v2.pdf", so the file is recognised when attached to a message.
  const name = `Proposta - ${document.customerName.replace(/[^\p{L}\p{N} ._-]/gu, '').trim().slice(0, 60) || 'cliente'} - v${document.version}.pdf`;
  return new Response(pdf as BodyInit, { headers: {
    'content-type': 'application/pdf',
    'content-disposition': `attachment; filename="proposta-v${document.version}.pdf"; filename*=UTF-8''${encodeURIComponent(name)}`,
    'cache-control': 'private, no-store'
  } });
}
