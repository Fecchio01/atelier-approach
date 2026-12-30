import { z } from 'zod';

import { getCurrentUser } from '@/lib/auth';
import { prisma } from '@/lib/db';
import { limits } from '@/lib/proposals/input';
import { linkOfRecord } from '@/lib/proposals/link';
import { createProposalVersion, previewProposal, ProposalError } from '@/lib/proposals/service';
import { currentOrganizationId } from '@/lib/tenant';

// Strict on purpose: totals are never read from the request.
const schema = z.object({
  items: z.array(z.object({ serviceId: z.string().min(1).max(128), quantity: z.number().int().min(1).max(limits.quantity).optional(), price: z.string().max(24).optional() }).strict()).min(1).max(limits.services),
  notes: z.string().max(limits.notes).nullish(),
  deliveryTime: z.string().max(limits.deliveryTime).nullish(),
  validUntil: z.string().datetime().nullish(),
  baseVersion: z.number().int().min(0).optional(),
  preview: z.boolean().optional()
}).strict();

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  if (!await getCurrentUser()) return Response.json({ error: 'Não autorizado.' }, { status: 401 });
  const { id } = await params;
  // The brand snapshot holds the logo itself: the list does not need it.
  const rows = await prisma.proposalVersion.findMany({ where: { proposal: { leadId: id } }, omit: { brand: true }, include: { lineItems: { orderBy: { id: 'asc' } }, links: { orderBy: [{ createdAt: 'desc' }, { id: 'desc' }], take: 1 } }, orderBy: [{ proposal: { currentVersion: 'desc' } }, { version: 'desc' }] });
  // Only the newest address of each version, and only what the screen shows of it.
  const versions = rows.map(({ links, ...version }) => ({ ...version, link: links?.[0] ? linkOfRecord(links[0]) : null }));
  const company = await prisma.organization.findUnique({ where: { id: await currentOrganizationId() }, select: { name: true, whatsapp: true } });
  return Response.json({ versions, companyName: company?.name ?? '', hasWhatsapp: Boolean(company?.whatsapp) }, { headers: { 'cache-control': 'private, no-store' } });
}

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  const user = await getCurrentUser();
  if (!user) return Response.json({ error: 'Não autorizado.' }, { status: 401 });
  const { id } = await params;
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: 'Confira os serviços, quantidades e preços.' }, { status: 400 });
  const { preview, validUntil, ...fields } = parsed.data;
  const input = { ...fields, leadId: id, validUntil: validUntil ? new Date(validUntil) : null };
  try {
    if (preview) return Response.json({ document: await previewProposal(input) });
    const version = await createProposalVersion(input, user.id);
    return Response.json({ version: { ...version, brand: undefined } });
  } catch (error) {
    if (error instanceof ProposalError) return Response.json({ error: error.message }, { status: 409 });
    console.error('proposal', error);
    return Response.json({ error: 'Não foi possível salvar a proposta agora. Tente de novo.' }, { status: 500 });
  }
}
