/*
 * A proposal ready to be shown: what one version says and the brand it was made with.
 * The PDF, the preview and, later, the public page all read it from here. It carries nothing
 * internal (catalogue price, ids, who made it), so it can be shown to the customer as it is.
 */
import type { Prisma } from '@prisma/client';

import { getCompanyBrand, type CompanyBrand, type LogoTone } from '../company-brand';
import { defaultBrandColor } from '../brand-colors';
import { prisma } from '../db';
import { totalsOf } from './input';

export type ProposalCompany = {
  name: string;
  primary: string;
  secondary: string | null;
  /** A data URL: PNG, JPEG or WebP. */
  logo: string | null;
  logoTone: LogoTone;
};

export type ProposalItem = {
  name: string;
  description: string;
  quantity: number;
  unitCents: number;
  totalCents: number;
  billingType: 'ONE_TIME' | 'MONTHLY';
};

export type ProposalDocument = {
  company: ProposalCompany;
  customerName: string;
  version: number;
  status: string;
  issuedAt: string;
  validUntil: string | null;
  deliveryTime: string | null;
  notes: string | null;
  items: ProposalItem[];
  oneTimeCents: number;
  monthlyCents: number;
};

export function brandSnapshot(brand: CompanyBrand): ProposalCompany {
  return {
    name: brand.companyName,
    primary: brand.primary,
    secondary: brand.secondary,
    logo: brand.logo ? `data:${brand.logo.contentType};base64,${brand.logo.bytes.toString('base64')}` : null,
    logoTone: brand.logo?.tone ?? 'mixed'
  };
}

const cents = (value: { toString(): string }) => Math.round(Number(value.toString()) * 100);

type Version = Prisma.ProposalVersionGetPayload<{ include: { lineItems: true } }>;

function toDocument(version: Version, company: ProposalCompany): ProposalDocument {
  const items = version.lineItems.map((line) => ({
    name: line.serviceName,
    description: line.description,
    quantity: line.quantity,
    unitCents: cents(line.price),
    totalCents: cents(line.price) * line.quantity,
    billingType: line.billingType
  }));
  return {
    company,
    customerName: version.customerName,
    version: version.version,
    status: version.status,
    issuedAt: version.createdAt.toISOString(),
    validUntil: version.validUntil?.toISOString() ?? null,
    deliveryTime: version.deliveryTime,
    notes: version.notes,
    items,
    ...totalsOf(items)
  };
}

/**
 * One version of the current company, or null. Without a session, wrap it in `runAsOrganization`.
 * Pass `leadId` when the address names the company, so that the two must agree.
 */
export async function getProposalDocument({ versionId, leadId }: { versionId: string; leadId?: string }): Promise<ProposalDocument | null> {
  const version = await prisma.proposalVersion.findFirst({
    where: { id: versionId, ...(leadId ? { proposal: { leadId } } : {}) },
    include: { lineItems: { orderBy: { id: 'asc' } } }
  });
  if (!version) return null;
  // Versions from before the snapshot carry the company's name and the default look.
  const company = (version.brand as ProposalCompany | null)
    ?? { name: (await getCompanyBrand()).companyName, primary: defaultBrandColor, secondary: null, logo: null, logoTone: 'mixed' as const };
  return toDocument(version, company);
}
