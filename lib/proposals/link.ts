/*
 * The public address of one proposal version: the only way into the system without signing in.
 * A code is looked up by its hash; everything after that happens inside the company that made it.
 */
import { createCipheriv, createDecipheriv, createHash, createHmac, randomBytes } from 'node:crypto';
import { ProposalVersionStatus, type ProposalLink } from '@prisma/client';

import { prisma, unscopedPrisma } from '../db';
import { addDays, saoPauloDay, saoPauloTime } from '../sao-paulo';
import { runAsOrganization } from '../tenant';
import { getProposalDocument, type ProposalDocument } from './document';
import { ProposalError } from './service';

const lifetimeMs = 30 * 864e5;
/** Opening again within this time is the same visit: a reload, or going back and forth to WhatsApp. */
const sameVisitMs = 30 * 60_000;
/** 24 random bytes: 192 bits, 32 characters. */
const codePattern = /^[A-Za-z0-9_-]{32}$/;
const hashOf = (code: string) => createHash('sha256').update(code).digest('base64url');

/*
 * The team copies the address again days later, so the code is kept, encrypted with a key that
 * lives outside the database: a copy of the database alone opens no proposal.
 */
function sealKey() {
  if (!process.env.AUTH_SECRET) throw new Error('AUTH_SECRET is required to make proposal links.');
  return createHmac('sha256', process.env.AUTH_SECRET).update('proposal-link').digest();
}

function seal(code: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv('aes-256-gcm', sealKey(), iv);
  const body = Buffer.concat([cipher.update(code, 'utf8'), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), body]).toString('base64url');
}

/** Null when the secret changed since: the address still opens, but it cannot be shown again. */
function unseal(sealed: string) {
  try {
    const bytes = Buffer.from(sealed, 'base64url');
    const decipher = createDecipheriv('aes-256-gcm', sealKey(), bytes.subarray(0, 12), { authTagLength: 16 });
    decipher.setAuthTag(bytes.subarray(12, 28));
    return Buffer.concat([decipher.update(bytes.subarray(28)), decipher.final()]).toString('utf8');
  } catch { return null; }
}

/** What the company record shows about a link. Never the hash or the sealed code. */
export function linkOfRecord(link: ProposalLink) {
  const code = link.disabledAt || link.expiresAt <= new Date() ? null : unseal(link.sealedCode);
  return {
    path: code ? `/p/${code}` : null,
    expiresAt: link.expiresAt.toISOString(),
    disabledAt: link.disabledAt?.toISOString() ?? null,
    openCount: link.openCount,
    firstOpenedAt: link.firstOpenedAt?.toISOString() ?? null,
    lastOpenedAt: link.lastOpenedAt?.toISOString() ?? null
  };
}

export type ProposalLinkView = ReturnType<typeof linkOfRecord>;

type Target = { leadId: string; versionId: string };

/** The version, only if it is of this company and of the current organization. */
async function versionOf({ leadId, versionId }: Target) {
  const version = await prisma.proposalVersion.findFirst({ where: { id: versionId, proposal: { leadId } }, select: { id: true, status: true, validUntil: true } });
  if (!version) throw new ProposalError('Versão não encontrada.');
  return version;
}

const newestLink = (versionId: string) => prisma.proposalLink.findFirst({ where: { versionId }, orderBy: [{ createdAt: 'desc' }, { id: 'desc' }] });

export async function createProposalLink(target: Target, actorId: string): Promise<ProposalLinkView> {
  const version = await versionOf(target);
  if (version.status !== ProposalVersionStatus.APPROVED && version.status !== ProposalVersionStatus.SENT) {
    throw new ProposalError('Só uma versão pronta recebe link. Marque-a como pronta antes.');
  }
  const now = new Date();
  // Valid through the whole of its last day in Brasília.
  const dayEnd = version.validUntil ? saoPauloTime(addDays(saoPauloDay(version.validUntil), 1), 0) : null;
  const expiresAt = new Date(Math.min(now.getTime() + lifetimeMs, dayEnd?.getTime() ?? Infinity));
  if (expiresAt <= now) throw new ProposalError('A validade desta versão já passou. Edite a proposta com uma nova validade.');

  return linkOfRecord(await prisma.$transaction(async (tx) => {
    // Two presses at once must not leave two addresses open.
    await tx.$queryRaw`WITH held AS MATERIALIZED (SELECT pg_advisory_xact_lock(hashtextextended(${`proposal-link:${version.id}`}, 0))) SELECT TRUE AS locked FROM held`;
    const open = await tx.proposalLink.findFirst({ where: { versionId: version.id, disabledAt: null, expiresAt: { gt: now } } });
    // One whose code can no longer be read is of no use to the team: it is replaced.
    if (open && unseal(open.sealedCode)) return open;
    if (open) await tx.proposalLink.update({ where: { id: open.id }, data: { disabledAt: now } });
    const code = randomBytes(24).toString('base64url');
    return tx.proposalLink.create({ data: { versionId: version.id, codeHash: hashOf(code), sealedCode: seal(code), createdById: actorId, createdAt: now, expiresAt } });
  }));
}

export async function disableProposalLink(target: Target) {
  const version = await versionOf(target);
  await prisma.proposalLink.updateMany({ where: { versionId: version.id, disabledAt: null }, data: { disabledAt: new Date() } });
}

/** "Desfazer": only the newest address comes back, so a replaced one stays closed. */
export async function restoreProposalLink(target: Target) {
  const version = await versionOf(target);
  const link = await newestLink(version.id);
  if (link?.disabledAt) await prisma.proposalLink.update({ where: { id: link.id }, data: { disabledAt: null } });
}

/** The one query made without a company: which link, if any, this code still opens. */
async function liveLink(code: string) {
  if (!codePattern.test(code)) return null;
  const link = await unscopedPrisma.proposalLink.findUnique({
    where: { codeHash: hashOf(code) }, select: { id: true, organizationId: true, versionId: true, expiresAt: true, disabledAt: true }
  });
  return link && !link.disabledAt && link.expiresAt > new Date() ? link : null;
}

/**
 * The proposal behind a public code, or null: an address that never existed, expired or was turned
 * off all answer the same.
 */
export async function openProposalLink(code: string): Promise<{ organizationId: string; whatsapp: string | null; document: ProposalDocument } | null> {
  const link = await liveLink(code);
  if (!link) return null;
  const document = await runAsOrganization(link.organizationId, () => getProposalDocument({ versionId: link.versionId }));
  if (!document) return null;
  const company = await prisma.organization.findUnique({ where: { id: link.organizationId }, select: { whatsapp: true } });
  return { organizationId: link.organizationId, whatsapp: company?.whatsapp ?? null, document };
}

/** A person saw the page. `viewerOrganizationId` is the company of whoever is signed in there, if anyone. */
export async function recordOpening(code: string, viewerOrganizationId: string | null) {
  const link = await liveLink(code);
  // The team checking its own proposal is not the customer opening it.
  if (!link || viewerOrganizationId === link.organizationId) return;
  const now = new Date();
  await runAsOrganization(link.organizationId, async () => {
    const counted = await prisma.proposalLink.updateMany({
      where: { id: link.id, OR: [{ lastOpenedAt: null }, { lastOpenedAt: { lt: new Date(now.getTime() - sameVisitMs) } }] },
      data: { openCount: { increment: 1 }, lastOpenedAt: now }
    });
    if (!counted.count) await prisma.proposalLink.updateMany({ where: { id: link.id }, data: { lastOpenedAt: now } });
    await prisma.proposalLink.updateMany({ where: { id: link.id, firstOpenedAt: null }, data: { firstOpenedAt: now } });
  });
}
