import type { Page } from '@playwright/test';

import { expect, open, test } from './support/fixtures';
import { baseURL } from './support/env';
import { leadName } from './support/seed';

const useLight = (page: Page) => page.context().addCookies([{ name: 'arvello_theme', value: 'light', url: baseURL }]);
const searchWindow = (page: Page) => page.getByRole('dialog', { name: 'Busca' });
const field = (page: Page) => searchWindow(page).getByRole('combobox');
const option = (page: Page, name: string | RegExp) => searchWindow(page).getByRole('option', { name });
const trigger = (page: Page, isMobile: boolean) => isMobile
  ? page.getByRole('navigation', { name: 'Navegação principal mobile' }).getByRole('button', { name: 'Buscar' })
  : page.locator('aside').getByRole('button', { name: /^Buscar/ });

async function openSearchWindow(page: Page, isMobile: boolean) {
  // A tap on a page that is still waking up does nothing, so try again.
  await expect(async () => {
    await trigger(page, isMobile).click({ timeout: 2_000 });
    await expect(field(page)).toBeFocused({ timeout: 2_000 });
  }).toPass();
}

for (const theme of ['dark', 'light'] as const) {
  test(`busca no modo ${theme}`, async ({ page, capture, isMobile }) => {
    if (theme === 'light') await useLight(page);
    await open(page, '/equipe');
    await capture(`menu-${theme}`, { strict: true });

    await openSearchWindow(page, isMobile);
    await capture(`busca-vazia-${theme}`, { strict: true });

    // Accents are not needed; arrows and Enter drive the list from the field.
    await field(page).fill('agua limpa');
    const company = option(page, new RegExp(leadName('aurora', 12)));
    await expect(company).toHaveAttribute('aria-selected', 'true');
    await expect(field(page)).toHaveAttribute('aria-activedescendant', (await company.getAttribute('id'))!);
    await capture(`busca-empresa-${theme}`, { strict: true });
    await page.keyboard.press('ArrowDown');
    await expect(option(page, /Perguntar ao Darwin/)).toHaveAttribute('aria-selected', 'true');
    await page.keyboard.press('ArrowDown');
    await expect(company).toHaveAttribute('aria-selected', 'true');

    // Focus stays inside the window and goes back where it came from.
    for (let press = 0; press < 6; press += 1) {
      await page.keyboard.press('Tab');
      expect(await page.evaluate(() => Boolean(document.activeElement?.closest('main')))).toBe(false);
    }
    await page.keyboard.press('Escape');
    await expect(searchWindow(page)).toBeHidden();
    await expect(trigger(page, isMobile)).toBeFocused();

    if (isMobile) {
      await page.getByRole('button', { name: 'Mais opções' }).click();
      await expect(page.getByRole('dialog', { name: 'Mais opções de navegação' })).toBeVisible();
      await capture(`menu-mais-${theme}`, { strict: true });
    }
  });
}

test('o atalho abre e fecha, e devolve o foco', async ({ page }) => {
  await open(page, '/crm');
  const funnelSearch = page.getByRole('searchbox', { name: 'Buscar empresas no funil' });
  await funnelSearch.focus();
  const shortcut = await page.evaluate(() => /Mac|iPhone|iPad/.test(navigator.platform)) ? 'Meta+k' : 'Control+k';
  await page.keyboard.press(shortcut);
  await expect(field(page)).toBeFocused();
  await page.keyboard.press(shortcut);
  await expect(searchWindow(page)).toBeHidden();
  await expect(funnelSearch).toBeFocused();
});

test('abre a ficha pelo telefone, no funil e fora dele, quantas vezes for', async ({ page, capture, isMobile }) => {
  const name = leadName('aurora', 6);
  const record = page.getByTestId('lead-modal-backdrop');
  await open(page, '/equipe');
  await openSearchWindow(page, isMobile);
  await field(page).fill('+55 21 98006 1016');
  await expect(option(page, new RegExp(name))).toBeVisible();
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/crm\?lead=/);
  await expect(record.getByRole('heading', { name })).toBeVisible();
  await capture('busca-ficha');
  await record.getByRole('button', { name: 'Fechar detalhes' }).click();
  await expect(record).toBeHidden();

  await openSearchWindow(page, isMobile);
  await field(page).fill('padaria');
  await option(page, new RegExp(name)).click();
  await expect(record.getByRole('heading', { name })).toBeVisible();
});

test('cria uma tarefa sem sair da tela', async ({ page, capture, isMobile }) => {
  const name = leadName('aurora', isMobile ? 4 : 3);
  await open(page, '/equipe');
  await openSearchWindow(page, isMobile);
  await field(page).fill('tarefa');
  await expect(option(page, 'Criar tarefa')).toHaveAttribute('aria-selected', 'true');
  await page.keyboard.press('Enter');
  await expect(field(page)).toHaveAccessibleName('Empresa da tarefa');
  await field(page).fill(name);
  await expect(option(page, new RegExp(name))).toBeVisible();
  await page.keyboard.press('Enter');
  const form = searchWindow(page).getByRole('form', { name: 'Nova ação' });
  await expect(form).toBeVisible();
  await capture('busca-tarefa', { strict: true });
  await form.getByLabel('Descrição da ação').fill('Ligar para combinar a visita');
  await form.getByLabel('Vencimento').fill('2030-01-15T10:00');
  const saved = page.waitForResponse((response) => response.request().method() === 'POST' && response.url().endsWith('/api/crm/tasks'));
  await form.getByRole('button', { name: 'Criar ação' }).click();
  expect((await saved).status()).toBe(201);
  await expect(searchWindow(page)).toBeHidden();
  await expect(page.getByText(`Tarefa criada para ${name}.`)).toBeVisible();
  await capture('busca-tarefa-criada');
});

test('sem resultado, a frase vai para o Darwin', async ({ page, capture, isMobile }) => {
  const phrase = 'como abordar uma floricultura';
  await open(page, '/metas');
  await openSearchWindow(page, isMobile);
  await field(page).fill(phrase);
  await expect(searchWindow(page).getByText('Nada encontrado.')).toBeVisible();
  await capture('busca-darwin', { strict: true });
  await page.keyboard.press('Enter');
  const log = page.getByRole('log', { name: 'Conversa com Darwin' });
  await expect(log.getByText(phrase, { exact: true })).toBeVisible();
  await expect(log.getByText(/Dados:/)).toBeVisible();
  await capture('busca-darwin-conversa');

  // The history is still there on the next visit.
  await page.getByRole('button', { name: 'Fechar conversa' }).click();
  await openSearchWindow(page, isMobile);
  await searchWindow(page).getByRole('button', { name: /^Abrir conversa com Darwin/ }).click();
  await expect(log.getByText(phrase, { exact: true })).toBeVisible();
});

test('uma resposta atrasada não troca a mais nova', async ({ page, isMobile }) => {
  let release = () => {};
  const held = new Promise<void>((resolve) => { release = resolve; });
  await page.route(/\/api\/companies\?q=padaria$/, async (route) => {
    await held;
    await route.continue().catch(() => {});
  });
  await open(page, '/equipe');
  await openSearchWindow(page, isMobile);
  const first = page.waitForRequest(/q=padaria$/);
  await field(page).fill('padaria');
  await first;
  await field(page).fill('otica');
  await expect(option(page, new RegExp(leadName('aurora', 8)))).toBeVisible();
  release();
  await page.waitForTimeout(1500);
  await expect(option(page, new RegExp(leadName('aurora', 8)))).toBeVisible();
  await expect(option(page, new RegExp(leadName('aurora', 6)))).toHaveCount(0);
});

test.describe('vendedor de outra empresa', () => {
  test.use({ persona: 'horizonte.vendedor' });

  test('só acha o que é seu e não vê ações de gestão', async ({ page, capture, isMobile }) => {
    await open(page, '/equipe');
    await openSearchWindow(page, isMobile);
    await expect(option(page, 'Criar tarefa')).toBeVisible();
    await expect(option(page, 'Convidar pessoa para a equipe')).toHaveCount(0);
    await expect(option(page, 'Importar resultados')).toHaveCount(0);
    await capture('busca-vendedor', { strict: true });
    await field(page).fill('padaria');
    await expect(option(page, new RegExp(leadName('horizonte', 6)))).toBeVisible();
    await expect(option(page, new RegExp(leadName('aurora', 6)))).toHaveCount(0);
  });
});

test('o Darwin em 3D só é baixado na tela dele', async ({ page, isMobile }) => {
  const model: string[] = [];
  // By content, since a finished build names its files by hash.
  page.on('response', async (response) => {
    if (!/\.js(\?|$)/.test(response.url())) return;
    const code = await response.text().catch(() => '');
    if (code.includes('WebGLRenderer')) model.push(new URL(response.url()).pathname);
  });
  for (const path of ['/', '/crm', '/pesquisa', '/metas', '/financeiro', '/relatorios', '/equipe', '/configuracoes']) {
    await open(page, path);
    await page.waitForLoadState('networkidle', { timeout: 5_000 }).catch(() => {});
  }
  // Neither the conversation nor the search brings it in.
  await openSearchWindow(page, isMobile);
  await searchWindow(page).getByRole('button', { name: /^Abrir conversa com Darwin/ }).click();
  await expect(page.getByRole('log', { name: 'Conversa com Darwin' })).toBeVisible();
  await page.waitForTimeout(2000);
  expect(model, 'fora da tela do Darwin').toEqual([]);

  await page.getByRole('button', { name: 'Fechar conversa' }).click();
  await open(page, '/agentes');
  await expect.poll(() => model.length, { message: 'na tela do Darwin' }).toBeGreaterThan(0);
  console.log(`[3D na tela do Darwin] ${model.join(', ')}`);
});
