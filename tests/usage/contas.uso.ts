import path from 'node:path';
import type { BrowserContext, Page } from '@playwright/test';
import { PrismaClient } from '@prisma/client';

import { baseURL, outputDir, usageDatabaseUrl } from './support/env';
import { expect, open, test } from './support/fixtures';
import { account } from './support/personas';

/** Aurora and Horizonte: different colours, people and companies; every lead name ends with the company's. */
const aurora = account('aurora.dono');
const horizonte = account('horizonte.dono');
const colors = { aurora: '#0b1f4d', horizonte: '#fde047' };
const ofAurora = /Aurora|Carla|Diego|Elisa|Campinas/;
const ofHorizonte = /Horizonte Contabilidade|Fábio|Gabriela|Hugo|Curitiba|(?<!Idiomas) Horizonte\b/;
const screens = ['/', '/painel', '/crm', '/pesquisa', '/metas', '/agentes', '/financeiro', '/relatorios', '/equipe', '/configuracoes'];

const database = () => new PrismaClient({ datasources: { db: { url: usageDatabaseUrl() } } });
let db: ReturnType<typeof database>;
test.beforeAll(async () => {
  db = database();
  await db.organization.update({ where: { id: 'cliente-aurora' }, data: { brandPrimary: colors.aurora } });
  await db.organization.update({ where: { id: 'cliente-horizonte' }, data: { brandPrimary: colors.horizonte } });
});
// The database is shared with the other areas, which expect the default brand.
test.afterAll(async () => {
  await db.organization.updateMany({ where: { id: { in: ['cliente-aurora', 'cliente-horizonte'] } }, data: { brandPrimary: null } });
  await db.$disconnect();
});
// Attempts of earlier scenarios must not add up.
test.beforeEach(async () => { test.slow(); await db.attemptLimit.deleteMany(); });

const pageAccount = (page: Page) => page.locator('html').getAttribute('data-account');
/** What is on screen and in the document, outside scripts that carry nothing of the company. */
const everything = (page: Page) => page.evaluate(() => document.body.innerText + ' ' + [...document.querySelectorAll('[aria-label],[alt],[title]')].map((element) => `${element.getAttribute('aria-label')} ${element.getAttribute('alt')} ${element.getAttribute('title')}`).join(' '));
const useTheme = (context: BrowserContext, theme: 'dark' | 'light') => context.addCookies([{ name: 'arvello_theme', value: theme, url: baseURL }]);

async function openAccounts(page: Page) {
  await page.getByRole('button', { name: /^Contas: / }).click();
  const sheet = page.getByRole('dialog', { name: /^(Contas|Sua conta)$/ });
  await expect(sheet.getByRole('button', { name: 'Adicionar conta' })).toBeVisible();
  return sheet;
}

async function fillEntry(page: Page, who: typeof aurora, remember = true) {
  await page.getByLabel('E-mail').fill(who.email);
  await page.getByLabel('Senha', { exact: true }).fill(who.password);
  if (!remember) await page.getByRole('checkbox', { name: /Lembrar esta conta/ }).uncheck();
  await page.getByRole('button', { name: 'Entrar', exact: true }).click();
}

/** Lands on the first screen of `who`, as a new document. */
async function arrived(page: Page, who: typeof aurora) {
  await expect.poll(() => new URL(page.url()).pathname, { timeout: 60_000 }).toBe('/');
  await expect.poll(() => pageAccount(page)).toBe(who.id);
  await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
  await expect.poll(() => page.locator('html').evaluate((html) => html.style.visibility)).toBe('');
  await expect.poll(() => page.getByRole('heading', { level: 1 }).first().evaluate((heading) => Object.keys(heading).some((key) => key.startsWith('__reactFiber')))).toBe(true);
}

async function addHorizonte(page: Page) {
  await open(page, '/');
  await (await openAccounts(page)).getByRole('button', { name: 'Adicionar conta' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Adicionar conta' })).toBeVisible();
  await fillEntry(page, horizonte);
  await arrived(page, horizonte);
}

async function switchTo(page: Page, who: typeof aurora, company: string) {
  await (await openAccounts(page)).getByRole('button', { name: new RegExp(`^Trocar para ${company}`) }).click();
  await arrived(page, who);
}

test('adicionar, trocar ida e volta, voltar no navegador, sem nada da outra empresa', async ({ page, context, capture }) => {
  await open(page, '/');
  let sheet = await openAccounts(page);
  await expect(sheet.getByRole('list', { name: 'Contas neste aparelho' })).toHaveCount(0);
  await capture('contas-uma', { strict: true });

  await sheet.getByRole('button', { name: 'Adicionar conta' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Adicionar conta' })).toBeVisible();
  await capture('contas-adicionar', { strict: true });
  await page.getByRole('link', { name: 'Cancelar', exact: true }).click();
  await arrived(page, aurora);

  await addHorizonte(page);
  // Marks this document: a switch must leave nothing of it.
  await page.evaluate(() => { (window as unknown as { same: boolean }).same = true; });
  await expect.poll(() => page.locator('html').getAttribute('style')).not.toContain(colors.aurora);

  const saved = (await context.cookies()).filter((cookie) => cookie.name.includes('arvello.saved'));
  expect(saved).toHaveLength(2);
  for (const cookie of saved) {
    expect(cookie).toMatchObject({ httpOnly: true, sameSite: 'Lax' });
    expect(cookie.expires - Date.now() / 1000).toBeGreaterThan(29 * 86_400);
    expect(cookie.value).not.toContain(account('aurora.dono').password);
  }
  expect(await page.evaluate(() => document.cookie)).not.toMatch(/arvello\.saved|session-token/);

  for (const theme of ['dark', 'light'] as const) {
    await useTheme(context, theme);
    await open(page, '/');
    sheet = await openAccounts(page);
    await expect(sheet.locator('[aria-current="true"]')).toContainText('Horizonte Contabilidade');
    await expect(sheet.getByRole('button', { name: `Trocar para Aurora Climatização, ${aurora.name}` })).toBeVisible();
    await expect(sheet.locator(`[data-account-color="${colors.aurora}"]`)).toBeVisible();
    await capture(`contas-lista-${theme}`, { strict: true });
    await page.keyboard.press('Escape');
    await expect(sheet).toBeHidden();
  }
  await useTheme(context, 'dark');

  await page.evaluate(() => { (window as unknown as { same: boolean }).same = true; });
  await switchTo(page, aurora, 'Aurora');
  expect(await page.evaluate(() => (window as unknown as { same?: boolean }).same)).toBeUndefined();
  await expect.poll(() => page.locator('html').getAttribute('style')).not.toContain(colors.horizonte);
  for (const screen of screens) {
    await open(page, screen);
    expect(await everything(page), `${screen} como Aurora`).not.toMatch(ofHorizonte);
  }

  await switchTo(page, horizonte, 'Horizonte');
  for (const screen of screens) {
    await open(page, screen);
    expect(await everything(page), `${screen} como Horizonte`).not.toMatch(ofAurora);
  }

  // Back to pages drawn for Aurora: they open again as Horizonte.
  for (let step = 0; step < screens.length + 2; step += 1) {
    await page.goBack({ waitUntil: 'load' }).catch(() => {});
    if (page.url() === 'about:blank') break;
    await expect.poll(() => page.locator('html').evaluate((html) => getComputedStyle(html).visibility)).toBe('visible');
    await expect.poll(() => everything(page), { message: `voltar ${step}: ${page.url()}` }).not.toMatch(ofAurora);
    expect(await pageAccount(page)).toBe(horizonte.id);
  }
});

test('outra aba percebe a troca e recarrega antes de qualquer ação', async ({ page, context }, testInfo) => {
  await open(page, '/');
  await addHorizonte(page);
  const old = await context.newPage();
  await open(old, '/crm');
  await expect(old.getByText(/ Horizonte/).first()).toBeVisible();

  await switchTo(page, aurora, 'Aurora');
  await expect.poll(() => pageAccount(old), { timeout: 60_000 }).toBe(aurora.id);
  await expect(old.getByText('A conta mudou em outra aba')).toBeVisible();
  await old.screenshot({ path: path.join(outputDir, testInfo.project.name, 'contas-outra-aba-atualizada.png') });
  expect(new URL(old.url()).pathname).toBe('/');
  expect(await everything(old)).not.toMatch(ofHorizonte);
  await old.close();
});

test('envio de uma aba da conta anterior é recusado pelo servidor e nada é gravado', async ({ page, context }) => {
  await open(page, '/');
  await addHorizonte(page);
  const old = await context.newPage();
  // A tab that never notices: it cannot read what the other tabs write. Only the server is left.
  await old.addInitScript(() => {
    const read = Storage.prototype.getItem;
    Storage.prototype.getItem = function (key: string) { return key === 'arvello:account' ? null : read.call(this, key); };
  });
  await open(old, '/crm');
  const lead = await db.lead.findFirstOrThrow({ where: { organizationId: 'cliente-horizonte', stage: 'CONTACTED' } });
  await switchTo(page, aurora, 'Aurora');
  const count = () => db.crmTask.count();
  const before = await count();

  const answer = old.waitForResponse((response) => response.url().endsWith('/api/crm/tasks') && response.request().method() === 'POST');
  await old.evaluate((leadId) => {
    void fetch('/api/crm/tasks', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ leadId, title: 'Da aba antiga', type: 'PHONE', priority: 'NORMAL', dueDate: new Date(Date.now() + 86_400_000).toISOString() }) });
  }, lead.id);
  const response = await answer;
  expect(response.status()).toBe(409);
  expect(response.request().headers()['x-arvello-account']).toBe(horizonte.id);
  expect(await count()).toBe(before);
  // The tab leaves for the current account and says why.
  await expect.poll(() => pageAccount(old), { timeout: 60_000 }).toBe(aurora.id);
  await expect(old.getByText('A conta mudou em outra aba')).toBeVisible();

  // The same from a button that is a server action: "Sair" in a tab of the previous account.
  await switchTo(page, horizonte, 'Horizonte');
  await open(old, '/equipe');
  // Screens fetched ahead of a click would be refused first and take the tab away before the button is pressed.
  await old.route((url) => url.searchParams.has('_rsc'), (route) => route.abort());
  await switchTo(page, aurora, 'Aurora');
  const refused = old.waitForResponse((reply) => reply.request().method() === 'POST');
  const phone = (old.viewportSize()?.width ?? 1440) < 768;
  // A tab in the background does not animate the drawer.
  await old.bringToFront();
  if (phone) await old.getByRole('button', { name: 'Mais opções' }).click();
  await old.getByRole('button', { name: 'Sair da conta' }).filter({ visible: true }).click();
  expect((await refused).status()).toBe(409);
  await open(page, '/');
  expect(await pageAccount(page)).toBe(aurora.id);
  expect((await context.cookies()).filter((cookie) => cookie.name.includes('arvello.saved'))).toHaveLength(2);
  await old.close();
});

test('pedido de outro site, ou de conta que não está no aparelho, é recusado', async ({ page }) => {
  await open(page, '/');
  const post = (data: Record<string, string>, headers: Record<string, string>) =>
    page.request.post('/api/accounts', { form: data, headers, maxRedirects: 0 });
  const notHere = await post({ action: 'switch', account: horizonte.id, from: aurora.id }, { origin: baseURL });
  expect(notHere.status()).toBe(403);
  expect(notHere.headers()['set-cookie'] ?? '').not.toContain('session-token=ey');
  for (const headers of [{ origin: 'https://evil.example' }, {}] as Record<string, string>[]) {
    expect((await post({ action: 'signout-all', from: aurora.id }, headers)).status()).toBe(403);
  }
  await open(page, '/');
  expect(await pageAccount(page)).toBe(aurora.id);
  const listed = await (await page.request.get('/api/accounts')).text();
  expect(listed).not.toMatch(/eyJ|passwordHash|"pw"/);
});

test('perder o acesso, remover, sair e sair de todas', async ({ page, context, capture }) => {
  await open(page, '/');
  await addHorizonte(page);
  await switchTo(page, aurora, 'Aurora');

  await db.memberProfile.update({ where: { id: horizonte.id }, data: { removedAt: new Date() } });
  let sheet = await openAccounts(page);
  await expect(sheet.getByText('Entre de novo')).toBeVisible();
  await expect(sheet).not.toContainText(ofHorizonte);
  await expect(sheet).toContainText(horizonte.email);
  await expect(sheet.getByRole('button', { name: /^Trocar para/ })).toHaveCount(0);
  await capture('contas-sem-acesso', { strict: true });
  await sheet.getByRole('link', { name: /Entre de novo/ }).click();
  await fillEntry(page, horizonte);
  await expect(page.getByRole('alert').filter({ hasText: 'não conferem' })).toBeVisible();
  await db.memberProfile.update({ where: { id: horizonte.id }, data: { removedAt: null } });

  await open(page, '/');
  sheet = await openAccounts(page);
  await sheet.getByRole('button', { name: `Remover Horizonte Contabilidade, ${horizonte.name} deste aparelho` }).click();
  await arrived(page, aurora);
  await expect((await openAccounts(page)).getByRole('list', { name: 'Contas neste aparelho' })).toHaveCount(0);
  await page.keyboard.press('Escape');

  await addHorizonte(page);
  await (await openAccounts(page)).getByRole('button', { name: 'Sair desta conta' }).click();
  await expect(page).toHaveURL(/\/login/);
  await expect(page.getByRole('heading', { name: 'Contas neste aparelho' })).toBeVisible();
  await expect(page.getByText(horizonte.email)).toHaveCount(0);
  await expect(page.locator('body')).not.toContainText(ofHorizonte);
  for (const theme of ['dark', 'light'] as const) {
    await useTheme(context, theme);
    await open(page, '/login');
    await capture(`contas-entrada-${theme}`, { strict: true });
  }
  await page.getByRole('button', { name: /^Trocar para Aurora/ }).click();
  await arrived(page, aurora);

  // The sidebar and drawer "Sair da conta" forgets the account too.
  await addHorizonte(page);
  if ((page.viewportSize()?.width ?? 1440) < 768) await page.getByRole('button', { name: 'Mais opções' }).click();
  await page.getByRole('button', { name: 'Sair da conta' }).filter({ visible: true }).click();
  await expect(page).toHaveURL(/\/login/);
  await expect(page.getByRole('button', { name: /^Trocar para Horizonte/ })).toHaveCount(0);
  await page.getByRole('button', { name: /^Trocar para Aurora/ }).click();
  await arrived(page, aurora);

  await addHorizonte(page);
  await (await openAccounts(page)).getByRole('button', { name: 'Sair de todas' }).click();
  await expect(page).toHaveURL(/\/login/);
  await expect(page.getByRole('heading', { name: 'Contas neste aparelho' })).toHaveCount(0);
  expect((await context.cookies()).filter((cookie) => /arvello\.saved|session-token/.test(cookie.name))).toHaveLength(0);
});

test('pela busca e pelo teclado', async ({ page, capture, isMobile }) => {
  await open(page, '/');
  await addHorizonte(page);
  if (isMobile) await page.getByRole('navigation', { name: 'Navegação principal mobile' }).getByRole('button', { name: 'Buscar' }).click();
  else await page.keyboard.press(process.platform === 'darwin' ? 'Meta+k' : 'Control+k');
  const search = page.getByRole('combobox');
  await expect(page.getByRole('option', { name: /^Trocar para Aurora/ })).toBeVisible();
  await search.fill('trocar');
  await capture('contas-busca', { strict: true });
  await search.press('Enter');
  await arrived(page, aurora);

  if (isMobile) return;
  const button = page.getByRole('button', { name: /^Contas: / });
  await button.focus();
  await page.keyboard.press('Enter');
  const target = page.getByRole('dialog').getByRole('button', { name: /^Trocar para Horizonte/ });
  await expect(target).toBeVisible();
  for (let step = 0; step < 10 && !await target.evaluate((element) => element === document.activeElement); step += 1) await page.keyboard.press('Tab');
  await page.keyboard.press('Enter');
  await arrived(page, horizonte);
});

test.describe('aparelho de outras pessoas', () => {
  test.use({ persona: null });

  test('sem lembrar: nada guardado e a sessão acaba com o navegador', async ({ page, context }) => {
    await open(page, '/login');
    await fillEntry(page, aurora, false);
    await arrived(page, aurora);
    const session = async () => (await context.cookies()).filter((cookie) => cookie.name.includes('session-token'));
    expect((await session()).map((cookie) => cookie.expires)).toEqual([-1]);
    // Opening pages does not turn it into a lasting one.
    await open(page, '/crm');
    await open(page, '/');
    expect((await session()).map((cookie) => cookie.expires)).toEqual([-1]);
    expect((await context.cookies()).filter((cookie) => cookie.name.includes('arvello.saved') && cookie.value)).toHaveLength(0);
    const sheet = await openAccounts(page);
    await expect(sheet).toContainText('não está lembrada');
    await sheet.getByRole('button', { name: 'Sair desta conta' }).click();
    await expect(page).toHaveURL(/\/login/);
    await expect(page.getByRole('heading', { name: 'Contas neste aparelho' })).toHaveCount(0);
  });

  test('criar empresa pelo caminho de adicionar mantém a conta anterior', async ({ page }) => {
    await open(page, '/login');
    await fillEntry(page, aurora);
    await arrived(page, aurora);
    await (await openAccounts(page)).getByRole('button', { name: 'Adicionar conta' }).click();
    await page.getByRole('link', { name: 'Criar minha empresa' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Criar minha empresa' })).toBeVisible();
    await page.getByLabel('Seu nome').fill('Nova Pessoa');
    await page.getByLabel('E-mail').fill(`nova-${Date.now()}@contas.test`);
    await page.getByLabel('Senha', { exact: true }).fill(aurora.password);
    await page.getByRole('button', { name: 'Criar conta' }).click();
    await expect(page).toHaveURL(/\/configurar-empresa/, { timeout: 60_000 });
    expect((await page.context().cookies()).filter((cookie) => cookie.name.includes('arvello.saved'))).toHaveLength(2);
    await expect.poll(() => page.locator('html').getAttribute('style')).toBeNull();
    await expect(page.locator('body')).not.toContainText(ofAurora);
  });
});

