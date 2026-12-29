import { beforeAll, beforeEach, describe, expect, test, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ user: vi.fn(), organization: { id: 'arvello' } }));
vi.mock('../../lib/auth', () => ({ getCurrentUser: mocks.user }));
// Overrides the single-company setup: here the person's company changes per scenario.
vi.mock('@/lib/tenant', () => ({
  PRIMARY_ORGANIZATION_ID: 'arvello',
  runAsOrganization: async (_id: string, work: () => Promise<unknown>) => await work(),
  currentOrganizationId: async () => mocks.organization.id,
  isPrimaryOrganization: async () => mocks.organization.id === 'arvello'
}));

import { GET } from '../../app/api/companies/route';
import { unscopedPrisma } from '../../lib/db';

const search = async (query: string) => {
  const response = await GET(new Request(`http://localhost/api/companies?q=${encodeURIComponent(query)}`));
  const body = await response.json() as { companies?: { id: string; name: string; stage: string; phone: string | null }[] };
  return { status: response.status, names: (body.companies ?? []).map(({ name }) => name), companies: body.companies ?? [] };
};

async function company(organizationId: string, name: string, data: { phone?: string; whatsapp?: string; stage?: 'CONTACTED' | 'DISCARDED' } = {}) {
  await unscopedPrisma.lead.create({ data: { organizationId, osmId: `cs/${name}`, name, ...data } });
}

beforeAll(async () => {
  await unscopedPrisma.organization.upsert({ where: { id: 'cs-other' }, create: { id: 'cs-other', name: 'Outra', inviteToken: 'cs-other' }, update: {} });
});

beforeEach(async () => {
  await unscopedPrisma.lead.deleteMany();
  mocks.organization.id = 'arvello';
  mocks.user.mockResolvedValue({ id: 'cs-seller', role: 'SELLER' });
});

describe('company search', () => {
  test('refuses whoever is not signed in', async () => {
    mocks.user.mockResolvedValue(null);
    expect((await search('padaria')).status).toBe(401);
  });

  test('finds by name without asking for accents, in any word order', async () => {
    await company('arvello', 'Lavanderia Água Limpa');
    await company('arvello', 'Ótica Visão Clara');
    expect((await search('agua limpa')).names).toEqual(['Lavanderia Água Limpa']);
    expect((await search('VISAO otica')).names).toEqual(['Ótica Visão Clara']);
    expect((await search('visão')).names).toEqual(['Ótica Visão Clara']);
  });

  test.each(['(21) 98000-1011', '21980001011', '+55 21 98000 1011', '021 98000-1011', '8000-1011'])('finds by phone typed as %s', async (typed) => {
    await company('arvello', 'Com telefone', { phone: '(21) 98000-1011' });
    await company('arvello', 'Outro número', { phone: '(21) 3333-4444' });
    expect((await search(typed)).names).toEqual(['Com telefone']);
  });

  test('finds by the number kept in the WhatsApp link, not by the text of the message', async () => {
    await company('arvello', 'Só WhatsApp', { whatsapp: 'https://api.whatsapp.com/send?phone=5521977776666&text=Pedido%20123456' });
    expect((await search('(21) 97777-6666')).names).toEqual(['Só WhatsApp']);
    expect((await search('123456')).names).toEqual([]);
  });

  test('never crosses companies, by name or by phone', async () => {
    await company('arvello', 'Padaria Daqui', { phone: '(21) 91111-2222' });
    await company('cs-other', 'Padaria De Lá', { phone: '(21) 93333-4444' });
    expect((await search('padaria')).names).toEqual(['Padaria Daqui']);
    expect((await search('21933334444')).names).toEqual([]);
    mocks.organization.id = 'cs-other';
    expect((await search('padaria')).names).toEqual(['Padaria De Lá']);
    expect((await search('21911112222')).names).toEqual([]);
  });

  test('limits the list and puts names that start with the typed text first', async () => {
    for (let index = 0; index < 12; index += 1) await company('arvello', `Casa do Bolo ${String(index).padStart(2, '0')}`);
    await company('arvello', 'Bolo da Vovó');
    const { names } = await search('bolo');
    expect(names).toHaveLength(8);
    expect(names[0]).toBe('Bolo da Vovó');
  });

  test('answers nothing for a text too short to mean anything', async () => {
    await company('arvello', 'Ab Company');
    expect((await search(' ')).names).toEqual([]);
    expect((await search('a')).names).toEqual([]);
  });
});
