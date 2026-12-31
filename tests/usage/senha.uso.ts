import { existsSync, readFileSync } from 'node:fs';
import type { Browser, BrowserContext, Page } from '@playwright/test';
import { PrismaClient } from '@prisma/client';

import { baseURL, emailOutbox, usageDatabaseUrl } from './support/env';
import { expect, open, signIn, test } from './support/fixtures';
import { account } from './support/personas';

/** Recovering the password by e-mail, and what a changed password does to the other devices. */
const person = account('horizonte.gestor');
const other = account('horizonte.vendedor');
const newPassword = 'senha-nova-dos-testes';

test.use({ persona: null });

const database = () => new PrismaClient({ datasources: { db: { url: usageDatabaseUrl() } } });
let db: ReturnType<typeof database>;
let original: Record<string, string>;
test.beforeAll(async () => {
  db = database();
  const rows = await db.memberCredential.findMany({ where: { memberId: { in: [person.id, other.id] } } });
  original = Object.fromEntries(rows.map((row) => [row.memberId, row.passwordHash]));
});
/** The other areas sign in with the seeded passwords. */
async function restore() {
  for (const [memberId, passwordHash] of Object.entries(original)) {
    await db.memberCredential.update({ where: { memberId }, data: { passwordHash } });
    await db.memberProfile.update({ where: { id: memberId }, data: { passwordStamp: null } });
  }
  await db.passwordReset.deleteMany();
  await db.attemptLimit.deleteMany();
}
test.beforeEach(async () => { test.slow(); await restore(); });
test.afterAll(async () => { await restore(); await db.$disconnect(); });

type Sent = { to: string[]; subject: string; text: string; html: string };
const sent = (): Sent[] => existsSync(emailOutbox) ? readFileSync(emailOutbox, 'utf8').trim().split('\n').map((line) => JSON.parse(line)) : [];
const sentTo = (email: string) => sent().filter((message) => message.to.includes(email));

const useTheme = (context: BrowserContext, theme: 'dark' | 'light') => context.addCookies([{ name: 'arvello_theme', value: theme, url: baseURL }]);

async function ask(page: Page, email: string) {
  await page.getByLabel('E-mail').fill(email);
  await page.getByRole('button', { name: 'Enviar link' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Confira seu e-mail' })).toBeVisible();
}

/** Asks for a link and returns it from the simulated e-mail. */
async function linkFor(page: Page, email: string) {
  const before = sentTo(email).length;
  await open(page, '/esqueci-a-senha');
  await ask(page, email);
  await expect.poll(() => sentTo(email).length).toBe(before + 1);
  return /https?:\/\/\S+\/redefinir-senha#[\w-]+/.exec(sentTo(email).at(-1)!.text)![0];
}

async function save(page: Page, password: string) {
  await page.getByLabel('Senha nova').fill(password);
  await page.getByRole('button', { name: 'Salvar senha' }).click();
}

/** A second device, signed in and remembering the account. */
async function device(browser: Browser, who: typeof person) {
  const context = await browser.newContext({ baseURL, storageState: undefined });
  const page = await context.newPage();
  await signIn(page, `${who.company}.${who.role}`);
  return { context, page };
}

for (const theme of ['dark', 'light'] as const) {
  const mode = theme === 'dark' ? 'preto' : 'claro';
  test(`esqueci a senha, do pedido à entrada com a nova (${mode})`, async ({ page, context, capture }) => {
    await useTheme(context, theme);
    await open(page, '/login');
    await capture(`senha-entrada-${mode}`, { strict: true });
    await page.getByRole('link', { name: 'Esqueci a senha' }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Esqueci a senha' })).toBeVisible();
    await capture(`senha-pedir-${mode}`, { strict: true });

    const total = sent().length;
    await ask(page, 'ninguem@horizonte.test');
    const unknown = await page.locator('main').innerText();
    await capture(`senha-enviado-${mode}`, { strict: true });

    const link = await linkFor(page, person.email);
    expect(await page.locator('main').innerText()).toBe(unknown);
    expect(sent().length).toBe(total + 1);
    expect(link.startsWith(`${baseURL}/redefinir-senha#`)).toBe(true);

    // A preview that only opens the page, without running it, then one that runs it: neither spends the link.
    expect((await page.request.get(link)).status()).toBe(200);
    for (let visit = 0; visit < 2; visit += 1) {
      await page.goto('about:blank');
      await page.goto(link);
      await expect(page.getByLabel('Senha nova')).toBeVisible();
    }
    await capture(`senha-nova-${mode}`, { strict: true });

    const field = page.getByLabel('Senha nova');
    await field.fill(newPassword);
    await expect(field).toHaveAttribute('type', 'password');
    await page.getByRole('button', { name: 'Mostrar senha' }).click();
    await expect(field).toHaveAttribute('type', 'text');
    await page.getByRole('button', { name: 'Mostrar senha' }).click();
    await expect(field).toHaveAttribute('type', 'password');

    await page.getByRole('button', { name: 'Salvar senha' }).click();
    await expect(page.getByRole('status')).toContainText('Senha atualizada');
    await capture(`senha-atualizada-${mode}`, { strict: true });
    await expect.poll(() => sentTo(person.email).at(-1)!.subject).toContain('mudou');
    expect(sentTo(person.email).at(-1)!.html).not.toContain('href');

    await page.goto('about:blank');
    await page.goto(link);
    await expect(page.getByRole('alert').filter({ hasText: 'Este link não vale mais' })).toBeVisible();
    await capture(`senha-link-gasto-${mode}`, { strict: true });

    await open(page, '/login');
    await page.getByLabel('E-mail').fill(person.email);
    await page.getByLabel('Senha', { exact: true }).fill(person.password);
    await page.getByRole('button', { name: 'Entrar', exact: true }).click();
    await expect(page.getByRole('alert').filter({ hasText: 'não conferem' })).toBeVisible();
    await page.getByLabel('E-mail').fill(person.email);
    await page.getByLabel('Senha', { exact: true }).fill(newPassword);
    await page.getByRole('button', { name: 'Entrar', exact: true }).click();
    await page.waitForURL((url) => url.pathname === '/');
  });
}

test('a página do link não é guardada, indexada nem revela de onde veio', async ({ page }) => {
  const response = await page.request.get('/redefinir-senha');
  expect(response.headers()['referrer-policy']).toBe('no-referrer');
  expect(response.headers()['cache-control']).toContain('no-store');
  expect(response.headers()['x-robots-tag']).toContain('noindex');
});

test('recuperar a senha derruba os outros aparelhos e a conta lembrada, só dela', async ({ page, browser }) => {
  const first = await device(browser, person);
  const untouched = await device(browser, other);
  await open(first.page, '/equipe');

  await page.goto(await linkFor(page, person.email));
  await save(page, newPassword);
  await expect(page.getByRole('status')).toContainText('Senha atualizada');

  // The open page leaves by itself, without a click.
  await first.page.waitForURL((url) => url.pathname === '/login', { timeout: 60_000 });
  await first.page.goto('/equipe');
  await first.page.waitForURL((url) => url.pathname === '/login');
  expect((await first.context.request.get('/api/session', { maxRedirects: 0 })).status()).toBe(401);
  await expect(first.page.getByRole('heading', { name: 'Contas neste aparelho' })).toBeVisible();
  await expect(first.page.getByText(person.email)).toBeVisible();

  await open(untouched.page, '/equipe');
  expect((await untouched.context.request.get('/api/session')).status()).toBe(204);
  await first.context.close();
  await untouched.context.close();
});

test('trocar a senha nas Configurações mantém este aparelho e derruba o outro', async ({ page, browser, capture }) => {
  await signIn(page, 'horizonte.gestor');
  const second = await device(browser, person);

  await open(page, '/configuracoes');
  await page.getByRole('tab', { name: 'Segurança' }).click();
  await page.getByRole('button', { name: 'Alterar senha' }).click();
  const fill = async (current: string) => {
    await page.getByLabel('Senha atual').fill(current);
    await page.getByLabel('Nova senha', { exact: true }).fill(newPassword);
    await page.getByLabel('Confirmar nova senha').fill(newPassword);
    await page.getByRole('button', { name: 'Atualizar senha' }).click();
  };
  for (let attempt = 0; attempt < 5; attempt += 1) {
    await fill('senha-errada-qualquer');
    await expect(page.getByRole('button', { name: 'Atualizar senha' })).toBeEnabled();
    await expect(page.getByRole('alert').filter({ hasText: 'senha atual não confere' })).toBeVisible();
    await expect(page.getByLabel('Senha atual')).toHaveValue('');
  }
  await fill(person.password);
  await expect(page.getByRole('alert').filter({ hasText: 'Muitas tentativas' })).toBeVisible();
  await db.attemptLimit.deleteMany();

  await fill(person.password);
  await expect(page.getByRole('status').filter({ hasText: 'Os outros aparelhos foram desconectados' })).toBeVisible();
  expect(new URL(page.url()).pathname).toBe('/configuracoes');
  await capture('senha-configuracoes', { strict: true });
  await open(page, '/equipe');
  expect((await page.request.get('/api/session')).status()).toBe(204);
  await expect.poll(() => sentTo(person.email).at(-1)?.subject).toContain('mudou');

  await second.page.goto('/equipe');
  await second.page.waitForURL((url) => url.pathname === '/login');
  await second.context.close();
});

test('no caminho de adicionar conta, o esqueci a senha volta para ele', async ({ page }) => {
  await signIn(page, 'aurora.dono');
  await open(page, '/login?adicionar=1');
  await page.getByRole('link', { name: 'Esqueci a senha' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Esqueci a senha' })).toBeVisible();
  await ask(page, 'ninguem@horizonte.test');
  await page.getByRole('link', { name: 'Voltar para a entrada' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Adicionar conta' })).toBeVisible();
});
