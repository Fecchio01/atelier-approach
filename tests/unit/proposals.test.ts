import { afterAll, beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';

// Two real companies on the real database: a proposal only ever uses what belongs to its own.
vi.unmock('@/lib/tenant');
const signedIn = vi.hoisted(() => ({ user: null as null | { id: string; role: string } }));
vi.mock('@/lib/auth', () => ({ getCurrentUser: async () => signedIn.user, auth: async () => null }));

import { GET as listVersions, POST as postProposal } from '../../app/api/leads/[id]/proposals/route';
import { saveCompanyBrand } from '../../lib/company-brand';
import { unscopedPrisma } from '../../lib/db';
import { getProposalDocument } from '../../lib/proposals/document';
import { approveProposalVersion, createProposalVersion, previewProposal } from '../../lib/proposals/service';
import { runAsOrganization } from '../../lib/tenant';

const one = 'proposal-test-one';
const two = 'proposal-test-two';
const as = <T,>(id: string, work: () => Promise<T>) => runAsOrganization(id, work);
const png = `data:image/png;base64,${Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1]).toString('base64')}`;
const remove = async () => {
  await unscopedPrisma.lead.deleteMany({ where: { organizationId: { in: [one, two] } } });
  await unscopedPrisma.serviceCatalogItem.deleteMany({ where: { organizationId: { in: [one, two] } } });
  await unscopedPrisma.organization.deleteMany({ where: { id: { in: [one, two] } } });
};

let lead: string;
let site: string;
let support: string;
let foreign: string;

beforeAll(async () => {
  await remove();
  await unscopedPrisma.organization.create({ data: { id: one, name: 'Aurora Clima', inviteToken: `${one}-invite` } });
  await unscopedPrisma.organization.create({ data: { id: two, name: 'Horizonte', inviteToken: `${two}-invite` } });
  const service = (organizationId: string, name: string, price: string, billingType: 'ONE_TIME' | 'MONTHLY') =>
    unscopedPrisma.serviceCatalogItem.create({ data: { organizationId, name, price, billingType, scope: 'Escopo' } });
  site = (await service(one, 'Site', '3500.00', 'ONE_TIME')).id;
  support = (await service(one, 'Suporte', '890.00', 'MONTHLY')).id;
  foreign = (await service(two, 'Contabilidade', '10.00', 'MONTHLY')).id;
});
afterAll(remove);

beforeEach(async () => {
  await unscopedPrisma.lead.deleteMany({ where: { organizationId: one } });
  lead = (await unscopedPrisma.lead.create({ data: { organizationId: one, osmId: 'proposal/1', name: 'Padaria Santa Rosa', stage: 'QUALIFIED' } })).id;
  await as(one, () => saveCompanyBrand({ primary: '#1d4ed8', secondary: null, logo: png, logoTone: 'mixed' }));
  signedIn.user = { id: 'seller', role: 'SELLER' };
});

const create = (items: Parameters<typeof createProposalVersion>[0]['items'], extra: Partial<Parameters<typeof createProposalVersion>[0]> = {}) =>
  as(one, () => createProposalVersion({ leadId: lead, items, ...extra }, 'seller'));

describe('creating a proposal', () => {
  test('an adjusted price and a quantity count only there, and the catalogue stays as it was', async () => {
    const version = await create([{ serviceId: site, price: '2.999,90' }, { serviceId: support, quantity: 3 }], { deliveryTime: '  15 dias  ' });

    expect(version.saleValue.toFixed(2)).toBe('5669.90');
    expect(version.mrr.toFixed(2)).toBe('2670.00');
    expect(version.deliveryTime).toBe('15 dias');
    const lines = version.lineItems.map((item) => [item.serviceName, item.price.toFixed(2), item.catalogPrice?.toFixed(2), item.quantity]);
    expect(lines).toEqual(expect.arrayContaining([['Site', '2999.90', '3500.00', 1], ['Suporte', '890.00', '890.00', 3]]));
    const catalogue = await unscopedPrisma.serviceCatalogItem.findUniqueOrThrow({ where: { id: site } });
    expect(catalogue.price.toFixed(2)).toBe('3500.00');
  });

  test.each([
    ['a negative price', { price: '-1' }],
    ['text as a price', { price: 'de graça' }],
    ['a price too large to store', { price: '99999999999' }],
    ['a quantity of zero', { quantity: 0 }],
    ['half a unit', { quantity: 1.5 }],
    ['more units than allowed', { quantity: 1000 }]
  ])('refuses %s', async (_, change) => {
    await expect(create([{ serviceId: site, ...change }])).rejects.toThrow();
    expect(await unscopedPrisma.proposalVersion.count({ where: { proposal: { leadId: lead } } })).toBe(0);
  });

  test('refuses a total too large to store, another company\'s service and a repeated one', async () => {
    await expect(create([{ serviceId: site, price: '9999999999', quantity: 2 }])).rejects.toThrow(/total/i);
    await expect(create([{ serviceId: foreign }])).rejects.toThrow(/catálogo/);
    await expect(create([{ serviceId: site }, { serviceId: site, price: '1' }])).rejects.toThrow();
  });

  test('a second version made from an outdated screen is refused', async () => {
    await create([{ serviceId: site }], { baseVersion: 0 });
    await expect(create([{ serviceId: site }], { baseVersion: 0 })).rejects.toThrow(/outra versão/);
    await expect(create([{ serviceId: site }], { baseVersion: 1 })).resolves.toMatchObject({ version: 2 });
  });

  test('two first versions at the same moment stay in one proposal', async () => {
    await Promise.allSettled([create([{ serviceId: site }]), create([{ serviceId: support }])]);
    expect(await unscopedPrisma.proposal.count({ where: { leadId: lead } })).toBe(1);
  });

  test('the preview shows the server totals and saves nothing', async () => {
    const document = await as(one, () => previewProposal({ leadId: lead, items: [{ serviceId: site, price: '3000' }, { serviceId: support, quantity: 2 }] }));

    expect(document).toMatchObject({ customerName: 'Padaria Santa Rosa', oneTimeCents: 300_000, monthlyCents: 178_000, company: { name: 'Aurora Clima', primary: '#1d4ed8' } });
    expect(JSON.stringify(document)).not.toContain('catalog');
    expect(await unscopedPrisma.proposal.count({ where: { leadId: lead } })).toBe(0);
  });
});

describe('what a version keeps', () => {
  test('an older version keeps its prices and brand after the company and the catalogue change', async () => {
    const first = await create([{ serviceId: site, price: '3000' }]);
    await as(one, () => saveCompanyBrand({ primary: '#b91c1c', secondary: '#f59e0b', logo: null }));
    await unscopedPrisma.organization.update({ where: { id: one }, data: { name: 'Novo Nome' } });
    const second = await create([{ serviceId: site, price: '2000' }]);

    const read = (id: string) => as(one, () => getProposalDocument({ versionId: id, leadId: lead }));
    expect(await read(first.id)).toMatchObject({ oneTimeCents: 300_000, company: { name: 'Aurora Clima', primary: '#1d4ed8', secondary: null, logo: png } });
    expect(await read(second.id)).toMatchObject({ oneTimeCents: 200_000, company: { name: 'Novo Nome', primary: '#b91c1c', secondary: '#f59e0b', logo: null } });
    await unscopedPrisma.organization.update({ where: { id: one }, data: { name: 'Aurora Clima' } });
  });

  test('a version saved before snapshots opens with the default brand', async () => {
    const version = await create([{ serviceId: support }]);
    await unscopedPrisma.$executeRawUnsafe(`UPDATE "${new URL(process.env.DATABASE_URL!).searchParams.get('schema')}"."ProposalVersion" SET "brand" = NULL WHERE "id" = '${version.id}'`);

    const document = await as(one, () => getProposalDocument({ versionId: version.id }));
    expect(document).toMatchObject({ monthlyCents: 89_000, company: { name: 'Aurora Clima', primary: '#a7d81a', logo: null } });
  });

  test('another company cannot open it', async () => {
    const version = await create([{ serviceId: site }]);
    expect(await as(two, () => getProposalDocument({ versionId: version.id }))).toBeNull();
    await expect(as(two, () => approveProposalVersion(lead, version.id, 'x'))).rejects.toThrow();
  });
});

describe('the proposal route', () => {
  const params = () => ({ params: Promise.resolve({ id: lead }) });
  const post = (body: unknown) => as(one, () => postProposal(new Request('http://localhost', { method: 'POST', body: JSON.stringify(body) }), params()));

  test('a seller creates one, and a total sent by the screen is refused', async () => {
    expect((await post({ items: [{ serviceId: site }], saleValue: '1' })).status).toBe(400);
    expect((await post({ items: [{ serviceId: site, price: '10,50' }] })).status).toBe(200);
  });

  test('the list has the catalogue price for the team and leaves the brand picture out', async () => {
    await post({ items: [{ serviceId: site, price: '10,50' }] });
    const body = await (await as(one, () => listVersions(new Request('http://localhost'), params()))).json();
    expect(body.versions[0].lineItems[0]).toMatchObject({ price: '10.5', catalogPrice: '3500' });
    expect(body.versions[0]).not.toHaveProperty('brand');
  });

  test('a closed company gets no new proposal', async () => {
    await unscopedPrisma.lead.update({ where: { id: lead }, data: { stage: 'WON' } });
    const response = await post({ items: [{ serviceId: site }] });
    expect(response.status).toBe(409);
  });
});
