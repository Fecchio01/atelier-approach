import { getCurrentUser } from '@/lib/auth';
import { buildSheet, parseExportRequest } from '@/lib/export/sheets';

export const dynamic = 'force-dynamic';

const headers = { 'cache-control': 'private, no-store' };
const refused = (error: string, status: number) => Response.json({ error }, { status, headers });

/**
 * The spreadsheets. A POST, so what was typed in a search goes in the body and stays out of
 * addresses and access logs. Each screen is open to every role, and so is its file.
 */
export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return refused('Entre de novo para baixar a planilha.', 401);
  const wanted = parseExportRequest(await request.json().catch(() => null));
  if (!wanted) return refused('Pedido de planilha não reconhecido.', 400);

  const sheet = await buildSheet(wanted, { id: user.id!, name: user.name || user.email || 'Membro atual' });
  if ('empty' in sheet) return new Response(null, { status: 204, headers });
  if ('tooMany' in sheet) return refused(sheet.tooMany, 413);
  const plain = sheet.filename.normalize('NFD').replace(/[^\x20-\x7e]/g, '');
  return new Response(sheet.body, {
    headers: {
      ...headers,
      'content-type': 'text/csv; charset=utf-8',
      'content-disposition': `attachment; filename="${plain}"; filename*=UTF-8''${encodeURIComponent(sheet.filename)}`
    }
  });
}
