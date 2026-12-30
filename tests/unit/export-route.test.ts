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

import { POST } from '../../app/api/export/route';
import { unscopedPrisma as db } from '../../lib/db';

const other = 'ex-other';

async function ask(body: unknown) {
  const response = await POST(new Request('http://localhost/api/export', { method: 'POST', body: JSON.stringify(body) }));
  const bytes = Buffer.from(await response.arrayBuffer()).toString('utf8');
  return {
    status: response.status,
    text: bytes,
    lines: bytes.replace(/^\uFEFF/, '').split('\r\n').filter(Boolean),
    name: decodeURIComponent(/filename\*=UTF-8''([^;]+)/.exec(response.headers.get('content-disposition') ?? '')?.[1] ?? ''),
    headers: response.headers
  };
}
const names = (lines: string[]) => lines.slice(1).map((line) => line.split(';')[0]);

async function lead(name: string, data: Record<string, unknown> = {}, organizationId = 'arvello') {
  return db.lead.create({ data: { organizationId, osmId: `ex/${organizationId}/${name}`, name, ...data } });
}

beforeAll(async () => {
  await db.organization.upsert({ where: { id: other }, create: { id: other, name: 'Outra', inviteToken: other }, update: {} });
  await db.organization.upsert({ where: { id: 'arvello' }, create: { id: 'arvello', name: 'Arvello', inviteToken: 'ex-arvello' }, update: {} });
});

beforeEach(async () => {
  await db.lead.deleteMany();
  await db.goal.deleteMany();
  await db.metricImportBatch.deleteMany();
  mocks.organization.id = 'arvello';
  mocks.user.mockResolvedValue({ id: 'ex-seller', role: 'SELLER', name: 'Vera Vendas' });
});

describe('who may export', () => {
  test.each(['companies', 'sales', 'report'])('%s is refused without a session', async (kind) => {
    mocks.user.mockResolvedValue(null);
    await lead('Segredo');
    const answer = await ask({ kind });
    expect(answer.status).toBe(401);
    expect(answer.text).not.toContain('Segredo');
    expect(answer.headers.get('cache-control')).toBe('private, no-store');
  });

  test('refuses a request it does not understand', async () => {
    expect((await ask({ kind: 'everything' })).status).toBe(400);
    expect((await ask(null)).status).toBe(400);
  });

  test('never carries another company into any of the files', async () => {
    const at = new Date();
    for (const [organizationId, name] of [['arvello', 'Padaria Daqui'], [other, 'Padaria De Lá']] as const) {
      const actorId = `ex-${organizationId}`;
      await lead(name, {
        stage: 'WON', wonAt: at, saleValue: organizationId === other ? 999 : 100, mrr: 10,
        activities: { create: [
          { actorId, type: 'CONTACT', channel: 'WHATSAPP', note: 'x', createdAt: at },
          { actorId, type: 'DISCARDED', note: 'x', discardReason: 'OTHER', discardNote: `nota ${name}`, createdAt: at }
        ] }
      }, organizationId);
    }
    for (const kind of ['companies', 'sales', 'report']) {
      const answer = await ask({ kind });
      expect(answer.status, kind).toBe(200);
      expect(answer.text, kind).not.toContain('De Lá');
      expect(answer.text, kind).not.toContain('999,00');
    }
    mocks.organization.id = other;
    const theirs = await ask({ kind: 'companies' });
    expect(names(theirs.lines)).toEqual(['Padaria De Lá']);
  });
});

describe('companies', () => {
  test('writes what the card shows, readable and without internal identifiers', async () => {
    const created = await lead('Ótica Visão', {
      stage: 'PROPOSAL', phone: '+55 21 98000-1011', address: 'Rua A, 10; fundos, CEP 01001-000', category: 'barber',
      stageEnteredAt: new Date('2026-12-02T15:00:00Z'),
      proposals: { create: { createdById: 'ex-seller', versions: { create: { version: 1, leadVersion: 1, customerName: 'c', contentHash: 'x', createdById: 'ex-seller', saleValue: 1500.5, mrr: 0 } } } },
      activities: { create: { actorId: 'ex-seller', type: 'CONTACT', channel: 'PHONE', note: 'anotação interna' } }
    });
    const answer = await ask({ kind: 'companies' });

    expect(answer.status).toBe(200);
    expect(answer.headers.get('content-type')).toBe('text/csv; charset=utf-8');
    expect(answer.headers.get('cache-control')).toBe('private, no-store');
    expect(answer.name).toMatch(/^Empresas - \d\d-\d\d-\d{4}\.csv$/);
    expect(answer.text.startsWith('\uFEFFEmpresa;Etapa;Telefone;')).toBe(true);
    expect(answer.lines[1]).toBe('Ótica Visão;Proposta enviada;(+55) 21 98000-1011;;;;"Rua A, 10; fundos, CEP 01001-000";Barbearia;;;;1500,50;;02/12/2026;;');
    expect(answer.text).not.toContain(created.id);
    expect(answer.text).not.toContain('anotação interna');
  });

  test('applies the search, the filter and the order of the screen, grouped by stage', async () => {
    await lead('Padaria Beta', { stage: 'PROPOSAL', phone: '(21) 90000-0001' });
    await lead('Padaria Alfa', { stage: 'PROPOSAL', phone: '(21) 90000-0002' });
    await lead('Padaria Sem Telefone', { stage: 'PROPOSAL' });
    await lead('Padaria Primeira', { stage: 'CONTACTED', phone: '(21) 90000-0003' });
    await lead('Açougue', { stage: 'CONTACTED', phone: '(21) 90000-0004' });

    const answer = await ask({ kind: 'companies', query: 'padaria', filter: 'has-contact', sort: 'name' });

    expect(names(answer.lines)).toEqual(['Padaria Primeira', 'Padaria Alfa', 'Padaria Beta']);
  });

  test('the client list is exported with its own search, latest first', async () => {
    await lead('Cliente Antigo', { stage: 'WON', wonAt: new Date('2026-01-10T15:00:00Z'), saleValue: 100 });
    await lead('Cliente Novo', { stage: 'WON', wonAt: new Date('2026-12-10T15:00:00Z'), saleValue: 200 });
    await lead('Ainda Não', { stage: 'CONTACTED' });

    const answer = await ask({ kind: 'companies', view: 'clients', query: 'cliente' });

    expect(names(answer.lines)).toEqual(['Cliente Novo', 'Cliente Antigo']);
    expect(answer.name).toMatch(/^Clientes - /);
  });

  test('says there is nothing instead of sending an empty file', async () => {
    await lead('Padaria');
    const answer = await ask({ kind: 'companies', query: 'oficina' });
    expect(answer.status).toBe(204);
    expect(answer.text).toBe('');
  });

  test('writes 5.000 companies, and refuses above the ceiling instead of cutting', async () => {
    const rows = (from: number, count: number) => Array.from({ length: count }, (_, index) => ({ osmId: `ex/v/${from + index}`, name: `Empresa ${from + index}`, phone: '21980001011' }));
    await db.lead.createMany({ data: rows(0, 5_000) });
    const started = Date.now();
    const full = await ask({ kind: 'companies' });
    expect(full.status).toBe(200);
    expect(full.lines).toHaveLength(5_001);
    console.log(`5.000 empresas: ${Date.now() - started} ms, ${Buffer.byteLength(full.text)} bytes`);

    await db.lead.createMany({ data: rows(5_000, 5_001) });
    const over = await ask({ kind: 'companies' });
    expect(over.status).toBe(413);
    expect(JSON.parse(over.text).error).toContain('10.001');
    expect(JSON.parse(over.text).error).toContain('10.000');
    // The screen's search brings it back under the ceiling.
    expect((await ask({ kind: 'companies', query: 'Empresa 1234' })).status).toBe(200);
  }, 60_000);
});

describe('sales and report', () => {
  const sell = async (name: string, value: number, at = new Date()) => {
    const company = await lead(name, { stage: 'WON', wonAt: at, saleValue: value, mrr: 90 });
    await db.saleEvent.create({ data: { leadId: company.id, actorId: 'ex-seller', saleValue: value, mrr: 90, occurredAt: at } });
  };

  test('the sales of the current cycle, as Financeiro lists them', async () => {
    await sell('Doceria', 1234.5);
    await sell('Antiga', 50, new Date(Date.now() - 70 * 864e5));

    const answer = await ask({ kind: 'sales' });

    expect(answer.lines[0]).toBe('Data;Empresa;Valor de venda;Mensalidade (MRR)');
    expect(answer.lines).toHaveLength(2);
    expect(answer.lines[1]).toMatch(/^\d\d\/\d\d\/\d{4};Doceria;1234,50;90,00$/);
    expect(answer.name).toMatch(/^Vendas - \d\d-\d\d-\d{4} a \d\d-\d\d-\d{4}\.csv$/);
  });

  test('a cycle without sales gives no file', async () => {
    expect((await ask({ kind: 'sales' })).status).toBe(204);
  });

  test('the report has the totals, channels, members and losses of the period', async () => {
    const at = new Date();
    await db.memberProfile.deleteMany();
    await db.memberProfile.create({ data: { id: 'ex-seller', name: 'Vera Vendas', email: 'vera@ex.test', role: 'SELLER' } });
    await sell('Doceria', 1000);
    await lead('Perdida', { stage: 'DISCARDED', activities: { create: [
      { actorId: 'ex-seller', type: 'CONTACT', channel: 'WHATSAPP', note: 'x', createdAt: at },
      { actorId: 'ex-seller', type: 'DISCARDED', note: 'x', discardReason: 'PRICE', createdAt: at }
    ] } });

    const answer = await ask({ kind: 'report', period: 'month' });

    expect(answer.status).toBe(200);
    expect(answer.name).toMatch(/^Relatório - 01-\d\d-\d{4} a \d\d-\d\d-\d{4}\.csv$/);
    expect(answer.lines).toContain('Receita vendida;1000,00');
    expect(answer.lines).toContain('Abordagens;1');
    expect(answer.lines).toContain('Ganhos;1');
    expect(answer.lines).toContain('Propostas enviadas;0');
    expect(answer.lines).toContain('Conversão;100%');
    expect(answer.lines).toContain('Preço;1;100%');
    expect(answer.lines).toContain('WhatsApp;1;0;0%');
    expect(answer.lines).toContain('Vera Vendas;1;0;0;1;1000,00');
  });

  test('the report follows the saved cycle chosen on screen', async () => {
    const start = new Date('2026-03-02T03:00:00Z');
    await db.goal.create({ data: { ownerId: '__team__', periodKind: 'WEEKLY', periodStart: start, periodEnd: new Date('2026-03-09T03:00:00Z') } });
    await sell('Março', 70, new Date('2026-03-04T15:00:00Z'));
    await sell('Agora', 5000);

    const answer = await ask({ kind: 'report', period: 'week', start: start.toISOString() });

    expect(answer.name).toBe('Relatório - 02-03-2026 a 08-03-2026.csv');
    expect(answer.lines).toContain('Receita vendida;70,00');
  });

  test('a period where nothing happened gives no file', async () => {
    expect((await ask({ kind: 'report' })).status).toBe(204);
  });
});
