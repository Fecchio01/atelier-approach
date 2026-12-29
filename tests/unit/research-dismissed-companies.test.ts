import { afterAll, beforeEach, expect, test } from 'vitest';

import { prisma } from '../../lib/db';
import type { ExternalBusiness } from '../../lib/osm';
import { filterAvailableCampaignBusinesses, persistCampaignCandidates } from '../../lib/research/candidates';

const business = (extra: Partial<ExternalBusiness> = {}): ExternalBusiness => ({
  osmId: 'apify/new', name: 'Barbearia do Porto', phone: null, website: null, instagram: null, whatsapp: null,
  address: 'R. das Flores, 100 - Centro, Niterói - RJ, 24000-000', category: 'Barbearia', source: 'Google Maps (Apify)', ...extra
});
const left = async (item: ExternalBusiness) => (await filterAvailableCampaignBusinesses(prisma, 'none', [item])).length;
const clean = async () => {
  await prisma.researchDismissal.deleteMany({ where: { ownerId: { startsWith: 'dismiss-test' } } });
  await prisma.prospectCandidate.deleteMany({ where: { externalId: { startsWith: 'dismiss-test' } } });
  await prisma.lead.deleteMany({ where: { osmId: { startsWith: 'dismiss-test' } } });
};
beforeEach(clean);
afterAll(clean);

const dismiss = (data: Record<string, unknown> = {}) => prisma.researchDismissal.create({
  data: { ownerId: 'dismiss-test-ana', osmId: 'fsq/old', name: 'Barbearia do Porto', phone: '(21) 98000-1000', address: 'Rua das Flores, 100, Niterói, RJ', ...data }
});

test('a company dismissed by anyone in the team does not come back', async () => {
  expect(await left(business({ osmId: 'fsq/old', name: 'Outro nome', address: null }))).toBe(1);
  await dismiss();
  expect(await left(business({ osmId: 'fsq/old', name: 'Outro nome', address: null }))).toBe(0);
});

test('nor with another identifier, recognised by its phone or by name and address', async () => {
  await dismiss();
  expect(await left(business({ name: 'Porto Barber', address: 'Outra rua, 5', phone: '+55 21 98000-1000' }))).toBe(0);
  expect(await left(business())).toBe(0);
  expect(await left(business({ address: 'Rua das Flores, 200, Niterói, RJ' }))).toBe(1);
  expect(await left(business({ name: 'Padaria Santa Rosa' }))).toBe(1);
});

test('a 0800 number shared by a whole chain does not hide its other units', async () => {
  await dismiss({ phone: '0800 123 4567' });
  expect(await left(business({ name: 'Outra unidade', address: 'Rua B, 9', phone: '0800 123 4567' }))).toBe(1);
});

test('a dismissal of another company does not count here', async () => {
  const row = await dismiss();
  await prisma.$executeRaw`UPDATE "atelier_test"."ResearchDismissal" SET "organizationId" = 'other' WHERE "id" = ${row.id}`;
  expect(await left(business({ phone: '21980001000' }))).toBe(1);
  await prisma.$executeRaw`DELETE FROM "atelier_test"."ResearchDismissal" WHERE "id" = ${row.id}`;
});

test('a company discarded in Darwin or already in the CRM is recognised in another source', async () => {
  await prisma.prospectCandidate.create({ data: { source: 'Foursquare', externalId: 'dismiss-test-1', name: 'Porto', normalizedName: 'porto', identityFingerprint: 'x', phone: '(21) 98000-2000', discardedAt: new Date() } });
  await prisma.lead.create({ data: { osmId: 'dismiss-test-2', name: 'Barbearia do Porto', address: 'Rua das Flores, 100, Niterói, RJ' } });
  expect(await left(business({ name: 'Outro', address: null, phone: '21 98000-2000' }))).toBe(0);
  expect(await left(business())).toBe(0);
});

test('a company accepted by its name is saved with the same analysis the search used', async () => {
  const campaign = await prisma.researchCampaign.create({ data: {
    ownerId: 'dismiss-test', idempotencyKey: `dismiss-test-${Date.now()}`, requestFingerprint: 'x', name: 'x', niche: 'advocacia', region: 'Niterói, RJ', criteria: {}, checkpoint: {}
  } });
  try {
    await prisma.$transaction((tx) => persistCampaignCandidates(tx, campaign.id, [business({ osmId: 'dismiss-test-law', name: 'Silva Advocacia', category: 'Office', source: 'Foursquare' })], null, 'advocacia'));
    const saved = await prisma.prospectCandidate.findFirst({ where: { externalId: 'dismiss-test-law' } });
    expect(saved?.commercialAnalysis).toMatchObject({ fitScore: 82 });
  } finally {
    await prisma.researchCampaign.delete({ where: { id: campaign.id } });
  }
});
