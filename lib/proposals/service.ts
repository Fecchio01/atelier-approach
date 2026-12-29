import { createHash } from 'node:crypto';
import { Prisma, ProposalVersionStatus } from '@prisma/client';

import { getCompanyBrand } from '@/lib/company-brand';
import { prisma } from '@/lib/db';
import { brandSnapshot, type ProposalDocument } from './document';
import { limits, maxCents, toCents, totalsOf } from './input';

/** Something the person can fix; its message goes to the screen. */
export class ProposalError extends Error {}

export type ProposalInput = {
  leadId: string;
  /** `price` is the unit price of this proposal only; left out, the catalogue's. */
  items: Array<{ serviceId: string; quantity?: number; price?: string | number }>;
  notes?: string | null;
  validUntil?: Date | null;
  deliveryTime?: string | null;
  /** The newest version the screen showed, so that two people do not answer over each other. */
  baseVersion?: number;
};

const closed = (stage: string) => stage === 'WON' || stage === 'DISCARDED';
const decimal = (value: number) => (value / 100).toFixed(2);

/** Everything a version will hold, checked and summed here; nothing is saved. */
async function prepare(input: ProposalInput) {
  const ids = input.items.map((item) => item.serviceId);
  if (!ids.length || ids.length > limits.services || new Set(ids).size !== ids.length) throw new ProposalError(`Selecione de 1 a ${limits.services} serviços do catálogo.`);
  const notes = input.notes?.trim() || null;
  const deliveryTime = input.deliveryTime?.trim() || null;
  if ((notes?.length ?? 0) > limits.notes) throw new ProposalError('As observações passaram do limite.');
  if ((deliveryTime?.length ?? 0) > limits.deliveryTime) throw new ProposalError('O prazo passou do limite.');
  const validUntil = input.validUntil ?? null;
  // A day of slack: "valid until today" was typed in a time zone that may be behind this clock.
  if (validUntil && !(validUntil.getTime() > Date.now() - 864e5)) throw new ProposalError('A validade já passou. Escolha outra data.');

  const lead = await prisma.lead.findUnique({ where: { id: input.leadId }, select: { id: true, name: true, version: true, stage: true } });
  if (!lead?.name?.trim()) throw new ProposalError('Empresa indisponível para proposta.');
  if (closed(lead.stage)) throw new ProposalError('Negócio ganho ou descartado não recebe proposta nova. Reabra a empresa antes.');

  const services = await prisma.serviceCatalogItem.findMany({ where: { id: { in: ids }, isActive: true } });
  if (services.length !== ids.length) throw new ProposalError('Um serviço saiu do catálogo. Atualize a página e tente de novo.');

  const lines = input.items
    .map((item) => {
      const service = services.find(({ id }) => id === item.serviceId)!;
      const quantity = item.quantity ?? 1;
      if (!Number.isInteger(quantity) || quantity < 1 || quantity > limits.quantity) throw new ProposalError(`Quantidade de “${service.name}”: use de 1 a ${limits.quantity}.`);
      const catalogCents = toCents(service.price.toFixed(2))!;
      const unitCents = item.price === undefined || item.price === '' ? catalogCents : toCents(item.price);
      if (unitCents === null) throw new ProposalError(`Preço de “${service.name}”: use um valor como 1.500,00.`);
      const description = [service.scope, service.deliverables, service.restrictions ? `Restrições: ${service.restrictions}` : null].filter(Boolean).join('\n').slice(0, 3000);
      return { serviceId: service.id, serviceName: service.name, description, unitCents, catalogCents, totalCents: unitCents * quantity, billingType: service.billingType, quantity };
    })
    .sort((a, b) => a.serviceName.localeCompare(b.serviceName, 'pt-BR'));
  const totals = totalsOf(lines);
  if (totals.oneTimeCents + totals.monthlyCents > maxCents) throw new ProposalError('O total passou do maior valor que o sistema guarda.');

  return { lead, customerName: lead.name.trim(), notes, deliveryTime, validUntil, lines, totals, company: brandSnapshot(await getCompanyBrand()) };
}

export async function previewProposal(input: ProposalInput): Promise<ProposalDocument> {
  const { customerName, notes, deliveryTime, validUntil, lines, totals, company } = await prepare(input);
  return {
    company, customerName, notes, deliveryTime, ...totals,
    version: (input.baseVersion ?? 0) + 1,
    status: ProposalVersionStatus.DRAFT,
    issuedAt: new Date().toISOString(),
    validUntil: validUntil?.toISOString() ?? null,
    items: lines.map((line) => ({ name: line.serviceName, description: line.description, quantity: line.quantity, unitCents: line.unitCents, totalCents: line.totalCents, billingType: line.billingType }))
  };
}

export async function createProposalVersion(input: ProposalInput, actorId: string) {
  const { lead, customerName, notes, deliveryTime, validUntil, lines, totals, company } = await prepare(input);
  const lineItems = lines.map((line) => ({
    serviceId: line.serviceId, serviceName: line.serviceName, description: line.description,
    price: decimal(line.unitCents), catalogPrice: decimal(line.catalogCents), billingType: line.billingType, quantity: line.quantity
  }));
  const snapshot = { leadId: lead.id, leadVersion: lead.version, customerName, notes, deliveryTime, validUntil: validUntil?.toISOString() ?? null, lineItems, company };
  const contentHash = createHash('sha256').update(JSON.stringify(snapshot)).digest('hex');

  return prisma.$transaction(async (tx) => {
    // One proposal per company at a time, or two first versions would each start their own.
    await tx.$queryRaw`WITH held AS MATERIALIZED (SELECT pg_advisory_xact_lock(hashtextextended(${`proposal:${lead.id}`}, 0))) SELECT TRUE AS locked FROM held`;
    const current = await tx.lead.findUnique({ where: { id: lead.id }, select: { version: true, stage: true } });
    if (!current || current.version !== lead.version || closed(current.stage)) throw new ProposalError('A empresa mudou enquanto a proposta era montada. Revise e tente novamente.');
    const existing = await tx.proposal.findFirst({ where: { leadId: lead.id }, orderBy: { currentVersion: 'desc' } });
    if (input.baseVersion !== undefined && input.baseVersion !== (existing?.currentVersion ?? 0)) {
      throw new ProposalError('Alguém salvou outra versão enquanto você preenchia. Confira a lista e salve de novo.');
    }
    const proposal = existing
      ? await tx.proposal.update({ where: { id: existing.id }, data: { currentVersion: { increment: 1 } } })
      : await tx.proposal.create({ data: { leadId: lead.id, createdById: actorId, currentVersion: 1 } });
    return tx.proposalVersion.create({
      data: {
        proposalId: proposal.id, version: proposal.currentVersion, status: ProposalVersionStatus.DRAFT, leadVersion: lead.version,
        customerName, notes, deliveryTime, validUntil, brand: company as unknown as Prisma.InputJsonObject,
        saleValue: decimal(totals.oneTimeCents + totals.monthlyCents), mrr: decimal(totals.monthlyCents), contentHash,
        createdById: actorId,
        lineItems: { create: lineItems }
      }, include: { lineItems: true }
    });
  });
}

export async function approveProposalVersion(leadId: string, versionId: string, actorId: string) {
  return prisma.$transaction(async (tx) => {
    const version = await tx.proposalVersion.findFirst({ where: { id: versionId, proposal: { leadId } }, include: { proposal: { include: { lead: true } } } });
    if (!version || version.status !== ProposalVersionStatus.DRAFT) throw new ProposalError('Esta versão não pode mais ser marcada como pronta.');
    if (version.proposal.lead.version !== version.leadVersion || closed(version.proposal.lead.stage)) throw new ProposalError('A empresa mudou depois desta versão. Edite a proposta para salvar uma versão nova.');
    return tx.proposalVersion.update({ where: { id: version.id }, data: { status: ProposalVersionStatus.APPROVED, approvedById: actorId, approvedAt: new Date() }, omit: { brand: true }, include: { lineItems: true } });
  });
}
