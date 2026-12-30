import { afterAll, beforeEach, describe, expect, test, vi } from 'vitest';

import { DELETE as deleteCompany } from '../../app/api/leads/[id]/route';
import { DELETE as emptyTrash } from '../../app/api/leads/trash/route';
import { prisma, unscopedPrisma } from '../../lib/db';
import { loadFinance } from '../../lib/finance';
import { loadForecast } from '../../lib/forecast-data';
import { loadLosses } from '../../lib/loss-data';
import { buildReport } from '../../lib/reports';

// Which company is asking; the database filters by it.
const asking = vi.hoisted(() => ({ id: 'arvello' }));
vi.mock('@/lib/tenant', () => ({
  PRIMARY_ORGANIZATION_ID: 'arvello',
  currentOrganizationId: async () => asking.id
}));

const at = (iso: string) => new Date(iso);
vi.mock('../../lib/auth', () => ({ getCurrentUser: async () => ({ id: 'ana', role: 'OWNER' }) }));

// March 2041, a cycle that starts on day 1, seen from the middle of it.
const from = at('2041-03-01T03:00:00Z');
const to = at('2041-04-01T03:00:00Z');
const now = at('2041-03-15T15:00:00Z');
let sequence = 0;

const discard = (createdAt: string, discardReason: string | null = null, discardNote: string | null = null) =>
  ({ actorId: 'ana', type: 'DISCARDED' as const, note: 'Lead descartado.', discardReason, discardNote, createdAt: at(createdAt) });
const move = (fromStage: string, toStage: string, createdAt = '2041-02-01T12:00:00Z') =>
  ({ actorId: 'ana', fromStage: fromStage as never, toStage: toStage as never, createdAt: at(createdAt) });

async function lead(data: Record<string, unknown> = {}) {
  sequence += 1;
  return prisma.lead.create({ data: { osmId: `numbers-${sequence}`, name: `Empresa ${sequence}`, ...data } as never });
}

async function proposal(leadId: string, versions: { saleValue: string; mrr: string }[]) {
  await prisma.proposal.create({ data: {
    leadId, createdById: 'ana', currentVersion: versions.length,
    versions: { create: versions.map((version, index) => ({ ...version, version: index + 1, leadVersion: 1, customerName: 'x', contentHash: 'x', createdById: 'ana' })) }
  } });
}

/** Writes as another company, then comes back. */
async function elsewhere(work: () => Promise<unknown>) {
  asking.id = 'other-company';
  try { await work(); } finally { asking.id = 'arvello'; }
}

beforeEach(async () => {
  asking.id = 'arvello';
  await unscopedPrisma.lead.deleteMany();
  await unscopedPrisma.lossRecord.deleteMany();
  await unscopedPrisma.metricImportBatch.deleteMany();
  await unscopedPrisma.goal.deleteMany();
});

// Its sales fall in the same made up weeks other files count.
afterAll(async () => { await unscopedPrisma.lead.deleteMany(); await unscopedPrisma.lossRecord.deleteMany(); });

describe('losses of a period', () => {
  test('counts each company once, with its latest reason, unless it came back', async () => {
    await lead({ stage: 'DISCARDED', activities: { create: discard('2041-03-02T12:00:00Z', 'PRICE') } });
    await lead({ name: 'Duas vezes', stage: 'DISCARDED', activities: { create: [discard('2041-03-02T12:00:00Z', 'PRICE'), discard('2041-03-09T12:00:00Z', 'OTHER', 'Fechou as portas')] } });
    await lead({ activities: { create: discard('2041-03-02T12:00:00Z', 'PRICE') }, stageHistory: { create: move('DISCARDED', 'CONTACTED', '2041-03-03T12:00:00Z') } });
    // Came back only after the period: it was a loss of March.
    await lead({ activities: { create: discard('2041-03-02T12:00:00Z', 'TIMING') }, stageHistory: { create: move('DISCARDED', 'CONTACTED', '2041-04-03T12:00:00Z') } });
    await lead({ stage: 'DISCARDED', activities: { create: discard('2041-03-04T12:00:00Z') } });
    await lead({ stage: 'DISCARDED', activities: { create: discard('2041-02-28T12:00:00Z', 'PRICE') } });
    await elsewhere(() => lead({ stage: 'DISCARDED', activities: { create: discard('2041-03-02T12:00:00Z', 'NO_FIT') } }));

    const losses = await loadLosses(from, to);

    expect(losses.total).toBe(4);
    expect(losses.reasons.map(({ label, count, percent }) => [label, count, percent])).toEqual([
      ['Preço', 1, 25], ['Momento', 1, 25], ['Outro', 1, 25], ['Sem motivo informado', 1, 25]
    ]);
    expect(losses.otherNotes).toEqual([expect.objectContaining({ company: 'Duas vezes', note: 'Fechou as portas' })]);
  });
});

describe('losses of companies erased for good', () => {
  test('stay counted by reason after the trash is emptied or the company goes back to the research, keeping no personal data', async () => {
    await lead({ stage: 'DISCARDED', activities: { create: discard('2041-03-02T12:00:00Z', 'PRICE') } });
    await lead({ stage: 'DISCARDED', activities: { create: [discard('2041-03-02T12:00:00Z', 'PRICE'), discard('2041-03-09T12:00:00Z', 'OTHER', 'Ligar para o João, 11 98888-0000')] } });
    const returned = await lead({ activities: { create: discard('2041-03-02T12:00:00Z', 'TIMING') }, stageHistory: { create: move('DISCARDED', 'CONTACTED', '2041-03-03T12:00:00Z') } });
    const research = await lead({ stage: 'DISCARDED', activities: { create: discard('2041-03-04T12:00:00Z', 'NO_FIT') } });
    await elsewhere(() => lead({ stage: 'DISCARDED', activities: { create: discard('2041-03-02T12:00:00Z', 'NO_FIT') } }));
    const counted = async () => { const { total, reasons } = await loadLosses(from, to); return { total, reasons }; };
    const before = await counted();
    expect(before.total).toBe(3);

    const one = (id: string) => deleteCompany(new Request('http://localhost', { method: 'DELETE' }), { params: Promise.resolve({ id }) });
    expect((await one(research.id)).status).toBe(200);
    expect((await one(returned.id)).status).toBe(200);
    await expect((await emptyTrash()).json()).resolves.toEqual({ deletedCount: 2 });

    expect(await prisma.lead.count()).toBe(0);
    expect(await counted()).toEqual(before);
    // Only what the sum by reason needs.
    expect((await loadLosses(from, to)).otherNotes).toEqual([]);
    expect(JSON.stringify(await unscopedPrisma.lossRecord.findMany())).not.toMatch(/João|98888|Empresa|numbers-/);
  });
});

describe('forecast read from the company history', () => {
  test('uses the current version of open proposals and the companies that already ended', async () => {
    for (let index = 0; index < 10; index += 1) {
      const won = index < 4;
      await lead({ stage: won ? 'WON' : 'DISCARDED', stageHistory: { create: [move('CONTACTED', 'PROPOSAL'), move('PROPOSAL', won ? 'WON' : 'DISCARDED')] } });
    }
    // Still open: not an outcome, however many stages it went through.
    const open = await lead({ stage: 'PROPOSAL', stageHistory: { create: move('CONTACTED', 'PROPOSAL') } });
    await proposal(open.id, [{ saleValue: '999.00', mrr: '0' }, { saleValue: '1200.00', mrr: '200.00' }]);
    const won = await lead({ stage: 'WON' });
    await proposal(won.id, [{ saleValue: '5000.00', mrr: '0' }]);
    await elsewhere(async () => {
      const other = await lead({ stage: 'PROPOSAL' });
      await proposal(other.id, [{ saleValue: '7000.00', mrr: '0' }]);
      await lead({ stage: 'WON', stageHistory: { create: move('PROPOSAL', 'WON') } });
    });

    const forecast = await loadForecast();

    expect(forecast.open).toEqual({ proposals: 1, oneTimeCents: 100_000, monthlyCents: 20_000 });
    expect(forecast.stages).toEqual([expect.objectContaining({ stage: 'PROPOSAL', decided: 10, won: 4, rate: 0.4 })]);
    expect(forecast.expected).toEqual({ oneTimeCents: 40_000, monthlyCents: 8_000 });
  });

  test('stays quick with a thousand companies', async () => {
    const stages = ['WON', 'DISCARDED', 'PROPOSAL', 'MEETING'] as const;
    await prisma.lead.createMany({ data: Array.from({ length: 1000 }, (_, index) => ({ id: `mil-${index}`, osmId: `mil-${index}`, stage: stages[index % 4] })) });
    await prisma.stageHistory.createMany({ data: Array.from({ length: 4000 }, (_, index) => ({ leadId: `mil-${index % 1000}`, actorId: 'ana', fromStage: 'CONTACTED' as const, toStage: stages[index % 4] })) });
    await prisma.activity.createMany({ data: Array.from({ length: 250 }, (_, index) => ({ leadId: `mil-${index * 4 + 1}`, ...discard('2041-03-02T12:00:00Z', 'PRICE') })) });

    const started = performance.now();
    const [forecast, losses] = await Promise.all([loadForecast(), loadLosses(from, to)]);

    expect(performance.now() - started).toBeLessThan(1500);
    expect(losses.total).toBe(250);
    expect(forecast.stages).toEqual([]);
  });
});

describe('Financeiro and Relatórios for the same cycle', () => {
  test('give the same sales, revenue and MRR, imported results included', async () => {
    const goal = { ownerId: '__team__', periodKind: 'MONTHLY' as const };
    // A cycle closed by hand on the 10th: it, not the calendar month, is the current one.
    const start = at('2041-03-10T14:00:00Z');
    await prisma.goal.create({ data: { ...goal, periodStart: at('2041-02-01T03:00:00Z'), periodEnd: start } });
    await prisma.goal.create({ data: { ...goal, periodStart: start, periodEnd: to } });
    const sale = (occurredAt: string, saleValue: number, mrr: number) => lead({ stage: 'WON', saleValue, mrr, wonAt: at(occurredAt), wonById: 'ana', saleEvents: { create: { actorId: 'ana', occurredAt: at(occurredAt), saleValue, mrr } } });
    await sale('2041-03-05T12:00:00Z', 700, 0);
    await sale('2041-03-12T12:00:00Z', 0.1, 0.1);
    await sale('2041-03-13T12:00:00Z', 0.2, 0.2);
    await prisma.metricImportBatch.create({ data: {
      ownerId: '__team__', actorId: 'ana', fileName: 'r.pdf', contentHash: 'r', periodStart: start, periodEnd: to,
      rows: { create: [{ metricKey: 'sales', label: 'Vendas', value: 2 }, { metricKey: 'revenue', label: 'Receita', value: 1000 }] }
    } });

    const finance = await loadFinance(now);
    const report = await buildReport({ from: start, to });

    const current = finance.cycles.at(-1)!;
    expect(current).toMatchObject({ start, end: to, count: 4, sales: 1000.3, mrr: 0.3, imported: { count: 2, sales: 1000, mrr: 0 } });
    expect([current.count, current.sales, current.mrr]).toEqual([report.goalActuals.sales, report.revenue.sales, Math.round(report.revenue.mrr * 100) / 100]);
    expect(finance.cycles.at(-2)).toMatchObject({ start: at('2041-02-01T03:00:00Z'), end: start, count: 1, sales: 700 });
    expect(finance.cycles).toHaveLength(6);
    expect(finance.cycles.at(-3)!.end).toEqual(at('2041-02-01T03:00:00Z'));
    expect(finance.latest.map((item) => item.saleValue)).toEqual([0.2, 0.1]);
    expect(finance.allMrr).toBe(0.3);
  });
});
