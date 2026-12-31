import { readFileSync } from 'node:fs';
import type { Browser, Locator, Page } from '@playwright/test';
import { PrismaClient } from '@prisma/client';

import { hashPassword } from '../../lib/password';
import { baseURL, usageDatabaseUrl } from './support/env';
import { expect, open, test } from './support/fixtures';
import { password } from './support/personas';

/*
 * The whole path of the day, twice, for two companies that know nothing of each other: research
 * (simulated sources), approach, "Como foi?", proposal, public link, sale, and then every screen
 * with numbers. The expected values are written out by hand from the prices below.
 */

type Company = {
  key: 'alfa' | 'beta';
  name: string;
  found: string[];
  /** How many of the found companies become an approach. The first one goes on to the sale. */
  approached: number;
  site: string;
  monthly: string;
  /** What this proposal and this sale ask for the site, as a person types it. */
  agreed: string;
  total: RegExp;
  mrr: RegExp;
  /** The sale in the spreadsheet of sales. */
  row: string;
  conversion: string;
};

const companies: Company[] = [
  {
    key: 'alfa', name: 'Completa Alfa', found: ['Oficina Alfa Primeira', 'Oficina Alfa Segunda', 'Oficina Alfa Terceira'], approached: 2,
    site: '3500', monthly: '890', agreed: '2.999,90', total: /R\$\s3\.889,90/, mrr: /R\$\s890(?![\d.,])/, row: ';3889,90;890,00', conversion: '50%'
  },
  {
    key: 'beta', name: 'Completa Beta', found: ['Padaria Beta Primeira', 'Padaria Beta Segunda'], approached: 1,
    site: '1200.50', monthly: '300.25', agreed: '1.100,10', total: /R\$\s1\.400,35/, mrr: /R\$\s300,25/, row: ';1400,35;300,25', conversion: '100%'
  }
];

const db = new PrismaClient({ datasources: { db: { url: usageDatabaseUrl() } } });
test.afterAll(() => db.$disconnect());
test.use({ persona: null });

/** A company with nothing recorded yet, so every number on screen comes from this scenario. */
async function create(company: Company, device: string) {
  const id = `completo-${company.key}-${device}`;
  const name = `${company.name} ${device}`;
  const email = `dono@${id}.test`;
  await db.organization.create({ data: { id, inviteToken: `${id}-convite`, name, niche: 'Automação', cities: ['Campinas - SP'], whatsapp: '+5519999998888', onboardedAt: new Date() } });
  await db.memberProfile.create({ data: { id: `${id}-dono`, organizationId: id, name: `Dona ${company.name}`, email, role: 'OWNER', credential: { create: { email, passwordHash: await hashPassword(password) } } } });
  await db.agentAutomationSettings.create({ data: { id, paused: true, prospectingEnabled: false } });
  for (const [service, price, billingType] of [['Site institucional', company.site, 'ONE_TIME'], ['Atendimento mensal', company.monthly, 'MONTHLY']] as const) {
    await db.serviceCatalogItem.create({ data: { organizationId: id, name: service, price, billingType, scope: 'Escopo fictício', deliverables: 'Entrega fictícia' } });
  }
  return { id, name, email };
}

async function enter(page: Page, email: string) {
  await page.context().clearCookies();
  await page.goto('/login');
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await page.waitForURL((url) => !url.pathname.startsWith('/login'));
}

async function pdfText(bytes: Buffer) {
  const pdfjs = await import('pdfjs-dist/legacy/build/pdf.mjs');
  const document = await pdfjs.getDocument({ data: new Uint8Array(bytes), useSystemFonts: false }).promise;
  const pages = await Promise.all(Array.from({ length: document.numPages }, async (_, index) => (await (await document.getPage(index + 1)).getTextContent()).items.map((item) => 'str' in item ? item.str : '').join(' ')));
  return pages.join(' ');
}

/** A number with its name, as the Painel and the Relatórios write it. */
const stat = (page: Page, label: string) => page.locator('main dl > div:visible').filter({ has: page.locator('dt', { hasText: new RegExp(`^${label}$`) }) }).first().locator('dd > span').first();

async function setGoals(page: Page) {
  await open(page, '/metas');
  for (const tab of ['Semanal', 'Mensal']) {
    await page.getByRole('tab', { name: tab, exact: true }).click();
    const panel = page.getByRole('tabpanel', { name: tab });
    await panel.getByRole('spinbutton', { name: 'Meta para abordagens' }).fill('4');
    await panel.getByRole('spinbutton', { name: 'Meta para vendas fechadas' }).fill('2');
    await panel.getByRole('textbox', { name: 'Meta para receita de vendas' }).fill('10.000,00');
    await panel.getByRole('button', { name: 'Salvar metas' }).click();
    await expect(panel.getByRole('status').filter({ hasText: /salv/i })).toBeVisible();
  }
}

/** The sources are outside this machine: the browser answers the search with made-up companies. */
async function research(page: Page, company: Company, device: string) {
  const businesses = company.found.map((name, index) => ({
    osmId: `overture/completo-${company.key}-${device}-${index}`, name, phone: `(19) 9${8000 + index}-1234`, website: null, instagram: null,
    whatsapp: `https://wa.me/55199${company.key === 'alfa' ? '81' : '72'}0000${index}0`, address: `Rua ${company.name}, ${index + 1}, Campinas - SP`,
    category: 'car_detailing', latitude: -22.9, longitude: -47.06, source: 'Overture', alreadyWorked: false
  }));
  await page.route('**/api/search?*', (route) => route.fulfill({ json: { businesses, searchId: company.key, hasMore: false } }));
  await open(page, '/pesquisa');
  await page.getByLabel('Nicho').fill('oficina');
  await page.getByRole('button', { name: 'Pesquisar', exact: true }).click();
  for (const name of company.found.slice(0, company.approached)) {
    const card = page.locator('article').filter({ hasText: name });
    await card.getByRole('button', { name: 'Marcar como abordada' }).click();
    await card.getByLabel('Canal').selectOption('WHATSAPP');
    await card.getByRole('button', { name: 'Salvar abordagem' }).click();
    await expect(card.getByText('Abordagem salva no funil.')).toBeVisible();
  }
  await page.unroute('**/api/search?*');
}

async function openRecord(page: Page, name: string) {
  const record = page.getByRole('dialog', { name, exact: true });
  await open(page, '/crm');
  await expect(async () => {
    await page.getByRole('button', { name: `Abrir detalhes de ${name}`, exact: true }).click();
    await expect(record).toBeVisible({ timeout: 3_000 });
  }).toPass();
  return record;
}

/** Out to WhatsApp and back, which is when the system asks. */
async function contact(page: Page, record: Locator, name: string) {
  const popup = page.waitForEvent('popup');
  await record.getByRole('link', { name: 'WhatsApp publicado' }).click();
  await (await popup).close();
  const visibility = (state: 'hidden' | 'visible') => page.evaluate((value) => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => value });
    document.dispatchEvent(new Event('visibilitychange'));
  }, state);
  await visibility('hidden');
  await page.waitForTimeout(3_200);
  await visibility('visible');
  const question = page.getByRole('dialog', { name: 'Como foi?' });
  await expect(question).toContainText(name);
  const saved = page.waitForResponse((response) => response.url().endsWith('/api/contacts'));
  await question.getByRole('button', { name: /^Respondeu/ }).click();
  expect((await saved).status()).toBe(201);
  await expect(record.getByLabel('Mover para etapa')).toHaveValue('IN_CONVERSATION');
}

async function moveTo(page: Page, record: Locator, stage: 'QUALIFIED' | 'PROPOSAL') {
  const moved = page.waitForResponse((response) => response.request().method() === 'PATCH' && response.url().includes('/api/leads/'));
  await record.getByLabel('Mover para etapa').selectOption(stage);
  expect((await moved).status()).toBe(200);
  await expect(record.getByLabel('Mover para etapa')).toBeEnabled();
  await expect(record.getByLabel('Mover para etapa')).toHaveValue(stage);
}

/** A visitor with no session at all, as the customer is. */
async function visitor(browser: Browser) {
  const context = await browser.newContext({ baseURL, storageState: undefined });
  await context.route((url) => !['127.0.0.1', 'localhost'].includes(url.hostname) && url.protocol.startsWith('http'), (route) => route.abort());
  return context;
}

async function proposal(page: Page, browser: Browser, record: Locator, company: Company, other: Company) {
  await record.getByRole('button', { name: 'Fazer proposta' }).click();
  const form = record.getByRole('region', { name: 'Fazer proposta' });
  await form.getByRole('checkbox', { name: 'Site institucional' }).check();
  await form.getByRole('checkbox', { name: 'Atendimento mensal' }).check();
  await form.getByLabel('Preço nesta proposta: Site institucional').fill(company.agreed);
  await form.getByRole('button', { name: 'Ver prévia' }).click();
  await expect(record.getByRole('article', { name: 'Prévia da proposta' })).toContainText(company.agreed);
  await record.getByRole('button', { name: 'Salvar proposta' }).click();
  await record.getByRole('button', { name: 'Marcar como pronta' }).click();
  await expect(record.getByText('Pronta para enviar', { exact: true })).toBeVisible();

  const pdfPath = (await record.getByRole('link', { name: 'Baixar PDF' }).getAttribute('href'))!;
  const pdf = await page.request.get(pdfPath);
  expect(pdf.headers()['content-type']).toBe('application/pdf');
  const text = await pdfText(await pdf.body());
  expect(text).toContain(company.name);
  expect(text).toContain(company.agreed);
  expect(text).not.toContain(other.name);

  await record.getByRole('button', { name: 'Criar link para o cliente' }).click();
  const address = (await record.getByRole('region', { name: 'Link para o cliente' }).getByText(/\/p\/[\w-]{32}$/).textContent())!;
  const link = new URL(address).pathname;

  const context = await visitor(browser);
  const customer = await context.newPage();
  await customer.goto(link);
  const sheet = customer.getByRole('article', { name: 'Proposta' });
  await expect(sheet).toContainText(company.agreed);
  await expect(sheet).toContainText(company.found[0]);
  await expect(customer.locator('body')).toContainText(company.name);
  await expect(customer.locator('body')).not.toContainText(other.name);
  const download = customer.waitForEvent('download');
  await customer.getByRole('link', { name: 'Baixar PDF' }).click();
  const fromLink = await pdfText(readFileSync(await (await download).path()));
  expect(fromLink).toContain(company.agreed);
  expect(fromLink).not.toContain(other.name);
  await context.close();
  return { pdfPath, link };
}

async function sell(page: Page, record: Locator, company: Company) {
  await record.getByRole('button', { name: 'Venda', exact: true }).click();
  await record.getByRole('checkbox', { name: /^Site institucional/ }).check();
  await record.getByRole('checkbox', { name: /^Atendimento mensal/ }).check();
  await record.getByLabel('Preço nesta venda: Site institucional').fill(company.agreed);
  await expect(record.getByLabel('Resumo da venda')).toContainText(company.total);
  const saved = page.waitForResponse((response) => response.request().method() === 'PATCH' && response.url().includes('/api/leads/'));
  await record.getByRole('button', { name: 'Fechar negócio' }).click();
  expect((await saved).status()).toBe(200);
  await expect(record.getByText('Negócio ganho.')).toBeVisible();
}

/** The same numbers on every screen that shows them, and no trace of the other company. */
async function numbers(page: Page, company: Company, other: Company, capture: (name: string) => Promise<unknown>) {
  const approaches = String(company.approached);
  const clean = async () => {
    for (const name of [other.name, ...other.found]) await expect(page.locator('body')).not.toContainText(name);
  };

  let reportPdf = '';
  for (const period of ['week', 'month']) {
    await open(page, `/relatorios?period=${period}`);
    await expect(stat(page, 'Receita vendida')).toHaveText(company.total);
    await expect(stat(page, 'Mensalidade \\(MRR\\)')).toHaveText(company.mrr);
    await expect(stat(page, 'Abordagens')).toHaveText(approaches);
    await expect(stat(page, 'Ganhos')).toHaveText('1');
    await expect(stat(page, 'Conversão')).toHaveText(company.conversion);
    await expect(stat(page, 'Interesses')).toHaveText(company.key === 'alfa' ? '1' : '0');
    await clean();
    reportPdf = (await page.getByRole('link', { name: 'Baixar PDF' }).getAttribute('href'))!;
  }
  await capture(`completo-relatorios-${company.key}`);

  await open(page, '/painel?period=month');
  await expect(stat(page, 'Receita vendida')).toHaveText(company.total);
  await expect(stat(page, 'Mensalidade \\(MRR\\)')).toHaveText(company.mrr);
  await expect(stat(page, 'Abordagens')).toHaveText(approaches);
  await expect(stat(page, 'Interesses')).toHaveText(company.key === 'alfa' ? '1' : '0');
  await expect(page.getByText('1 negócio ganho').first()).toBeVisible();
  await clean();
  await capture(`completo-painel-${company.key}`);

  await open(page, '/financeiro');
  await expect(stat(page, 'Vendas no ciclo')).toHaveText(company.total);
  await expect(stat(page, 'Mensalidade \\(MRR\\) vendida no ciclo')).toHaveText(company.mrr);
  await expect(stat(page, 'Ticket médio do ciclo')).toHaveText(company.total);
  await expect(page.getByText('1 negócio fechado')).toBeVisible();
  await clean();
  await capture(`completo-financeiro-${company.key}`);

  await open(page, '/metas');
  // The screen remembers the tab left open on this device.
  await page.getByRole('tab', { name: 'Semanal', exact: true }).click();
  const weekly = page.getByRole('tabpanel', { name: 'Semanal' });
  await expect(weekly.getByLabel(new RegExp(`^Abordagens: ${approaches} de 4$`))).toBeVisible();
  await expect(weekly.getByLabel(/^Vendas fechadas: 1 de 2$/)).toBeVisible();
  await expect(weekly.getByLabel(/^Propostas enviadas: 1 de /)).toBeVisible();
  await expect(weekly.getByLabel(new RegExp(`^Receita de vendas: ${company.total.source} de R\\$\\s10\\.000$`))).toBeVisible();
  await clean();
  await capture(`completo-metas-${company.key}`);

  await open(page, '/crm');
  // The sold company left the funnel for the clients; the second approach is still there.
  const card = (name: string) => page.getByRole('button', { name: `Abrir detalhes de ${name}`, exact: true });
  if (company.approached > 1) await expect(card(company.found[1])).toBeVisible();
  await expect(card(company.found[0])).toHaveCount(0);
  await clean();
  await page.getByRole('tab', { name: /Clientes ativos/ }).click();
  await expect(page.getByRole('tabpanel')).toContainText(company.found[0]);
  await expect(page.getByRole('tabpanel')).toContainText(company.total);
  await clean();
  await open(page, '/');
  await clean();

  const sales = await page.request.post('/api/export', { data: { kind: 'sales', filters: {} } });
  const csv = await sales.text();
  expect(csv).toContain(company.row);
  expect(csv).toContain(company.found[0]);
  expect(csv.trim().split('\r\n')).toHaveLength(2);
  const report = await page.request.get(reportPdf);
  expect(report.headers()['content-type']).toBe('application/pdf');
  const text = await pdfText(await report.body());
  expect(text).toMatch(company.total);
  expect(text).not.toContain(other.name);
}

test('do começo ao fim, com duas empresas que não se enxergam', async ({ page, browser, capture }, info) => {
  test.setTimeout(600_000);
  const device = info.project.name;
  const accounts = [await create(companies[0], device), await create(companies[1], device)];
  const made: { lead: string; pdfPath: string; link: string }[] = [];

  for (const [index, company] of companies.entries()) {
    const other = companies[1 - index];
    await enter(page, accounts[index].email);
    await setGoals(page);
    await research(page, company, device);

    const record = await openRecord(page, company.found[0]);
    await contact(page, record, company.found[0]);
    if (company.key === 'alfa') await moveTo(page, record, 'QUALIFIED');
    await moveTo(page, record, 'PROPOSAL');
    const sent = await proposal(page, browser, record, company, other);
    await sell(page, record, company);
    await capture(`completo-venda-${company.key}`);
    const lead = await db.lead.findFirstOrThrow({ where: { organizationId: accounts[index].id, name: company.found[0] } });
    made.push({ lead: lead.id, ...sent });
  }

  // Each one again, now that both have data.
  for (const [index, company] of companies.entries()) {
    const other = companies[1 - index];
    await enter(page, accounts[index].email);
    await numbers(page, company, other, (name) => capture(name));

    // Asking the server for the other company's things by their ids gives nothing and changes nothing.
    const theirs = made[1 - index];
    const lead = `/api/leads/${theirs.lead}`;
    const version = theirs.pdfPath.replace(/\/pdf(\?.*)?$/, '');
    // Even knowing the exact stage and date the change has to match.
    const sold = await db.lead.findUniqueOrThrow({ where: { id: theirs.lead } });
    const refusals = {
      ficha: await page.request.get(lead),
      mover: await page.request.patch(lead, { data: { stage: 'DISCARDED', discardReason: 'PRICE', expectedStage: sold.stage, expectedStageEnteredAt: sold.stageEnteredAt.toISOString() } }),
      devolver: await page.request.delete(lead),
      pdf: await page.request.get(theirs.pdfPath),
      criarLink: await page.request.post(`${version}/link`),
      desligarLink: await page.request.delete(`${version}/link`),
      mensagens: await page.request.get(`${lead}/messages`),
      contato: await page.request.post('/api/contacts', { data: { requestId: crypto.randomUUID(), channel: 'PHONE', outcome: 'REPLIED', target: { leadId: theirs.lead } } })
    };
    for (const [what, response] of Object.entries(refusals)) {
      // The link routes answer "version not found" as a refusal of the change (409).
      expect(response.status(), what).toBe(what.endsWith('Link') ? 409 : 404);
      expect(await response.text(), what).not.toContain(other.found[0]);
    }
    // Lists answer as if the company did not exist: empty.
    expect(await (await page.request.get(`${lead}/proposals`)).json()).toMatchObject({ versions: [] });
    expect(await (await page.request.get(`${lead}/cadence`)).json()).toEqual({ enrollment: null });
    expect((await db.lead.findUniqueOrThrow({ where: { id: theirs.lead } })).stage).toBe('WON');
    const search = await page.request.get(`/api/companies?q=${encodeURIComponent(other.found[0])}`);
    expect(await search.json()).toEqual({ companies: [] });
    for (const kind of ['companies', 'sales', 'report'] as const) {
      const sheet = await (await page.request.post('/api/export', { data: { kind, filters: {} } })).text();
      for (const name of [other.name, ...other.found]) expect(sheet, kind).not.toContain(name);
    }
  }
  expect(await db.proposalLink.count({ where: { organizationId: { in: accounts.map(({ id }) => id) }, disabledAt: null } })).toBe(2);
});
