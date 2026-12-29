import type { Page } from '@playwright/test';

import { expect, open, test } from './support/fixtures';
import { baseURL } from './support/env';

const useTheme = (page: Page, theme: 'auto' | 'dark' | 'light') =>
  page.context().addCookies([{ name: 'arvello_theme', value: theme, url: baseURL }]);
const paint = (page: Page, selector: string) => page.locator(selector).first().evaluate((element) => getComputedStyle(element).backgroundColor);
const canvas = { dark: 'rgb(0, 0, 0)', light: 'rgb(245, 245, 247)' };

for (const theme of ['dark', 'light'] as const) {
  test(`estrutura e Equipe no modo ${theme}`, async ({ page, capture, isMobile }) => {
    if (theme === 'light') await useTheme(page, 'light');
    await open(page, '/equipe');
    expect(await paint(page, 'body')).toBe(canvas[theme]);
    await capture(`base-equipe-${theme}`, { strict: true });

    const options = page.getByRole('button', { name: 'Opções de Diego Prado' });
    await options.click();
    const menu = page.getByRole('menu', { name: 'Opções de Diego Prado' });
    await expect(menu.getByRole('menuitemradio', { name: 'Gestor' })).toBeFocused();
    await capture(`base-menu-${theme}`);
    await page.keyboard.press('Escape');
    await expect(menu).toBeHidden();
    await expect(options).toBeFocused();

    await options.click();
    await menu.getByRole('menuitem', { name: 'Remover da equipe' }).click();
    const sheet = page.getByRole('dialog', { name: 'Remover Diego Prado?' });
    await expect(sheet).toBeVisible();
    await capture(`base-folha-${theme}`, { strict: true });
    // Focus never leaves the sheet for the page behind it.
    for (let press = 0; press < 5; press += 1) {
      await page.keyboard.press('Tab');
      expect(await page.evaluate(() => Boolean(document.activeElement?.closest('main')) && !document.activeElement?.closest('dialog'))).toBe(false);
    }
    await page.keyboard.press('Escape');
    await expect(sheet).toBeHidden();
    await expect(options).toBeFocused();

    if (isMobile) {
      await page.getByRole('button', { name: 'Mais opções' }).click();
      await expect(page.getByRole('dialog', { name: 'Mais opções de navegação' })).toBeVisible();
      await capture(`base-gaveta-${theme}`, { strict: true });
      await page.getByRole('button', { name: 'Fechar menu' }).click();
    }

    await page.getByRole('button', { name: /^Abrir conversa com Darwin/ }).click();
    await expect(page.getByRole('dialog', { name: 'Darwin' })).toBeVisible();
    await capture(`base-darwin-${theme}`);
  });

  test.describe(`vendedor ${theme}`, () => {
    test.use({ persona: 'aurora.vendedor' });
    test('vê a equipe sem controles de gestão', async ({ page, capture }) => {
      await useTheme(page, theme);
      await open(page, '/equipe');
      await expect(page.getByRole('button', { name: /^Opções de/ })).toHaveCount(0);
      await capture(`base-equipe-vendedor-${theme}`, { strict: true });
    });
  });
}

test('a escolha fica no aparelho e a página já chega pintada', async ({ page, capture }) => {
  await open(page, '/configuracoes');
  const choice = page.getByRole('radiogroup', { name: 'Tema' });
  await expect(choice.getByRole('radio', { name: 'Preto' })).toBeChecked();
  await choice.getByRole('radio', { name: 'Claro' }).click();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'light');
  await capture('base-configuracoes-claro');

  // What the server sends, before any script runs.
  expect(await (await page.request.get('/equipe')).text()).toContain('data-theme="light"');
  await open(page, '/configuracoes');
  await expect(choice.getByRole('radio', { name: 'Claro' })).toBeChecked();

  await choice.getByRole('radio', { name: 'Claro' }).press('ArrowLeft');
  await expect(choice.getByRole('radio', { name: 'Preto' })).toBeChecked();
  await expect(page.locator('html')).toHaveAttribute('data-theme', 'dark');
});

test('automático segue o aparelho', async ({ page, capture }) => {
  await useTheme(page, 'auto');
  await page.emulateMedia({ colorScheme: 'light' });
  await open(page, '/equipe');
  expect(await paint(page, 'body')).toBe(canvas.light);
  await page.emulateMedia({ colorScheme: 'dark' });
  await expect.poll(() => paint(page, 'body')).toBe(canvas.dark);
  await capture('base-equipe-auto');
});

test('contraste maior troca o translúcido por fundo sólido', async ({ page, capture, isMobile }) => {
  await page.emulateMedia({ contrast: 'more' });
  await open(page, '/equipe');
  // The phone has floating bars on screen; on a computer the search window is the floating layer.
  if (!isMobile) await page.locator('aside').getByRole('button', { name: /^Buscar/ }).click();
  const floating = page.locator('.material-bar:visible, .material-sheet:visible').first();
  expect(await floating.evaluate((element) => getComputedStyle(element).backdropFilter)).toBe('none');
  await capture('base-equipe-contraste', { strict: true });
});

test('tela ainda não convertida continua preta no claro', async ({ page, capture }) => {
  await useTheme(page, 'light');
  await open(page, '/financeiro');
  expect(await paint(page, 'body')).toBe(canvas.light);
  expect(await paint(page, '[data-testid="app-content-canvas"] > [data-theme-legacy]')).toBe(canvas.dark);
  await capture('base-financeiro-antigo-claro');
});

test.describe('mudanças na equipe', () => {
  test.use({ persona: 'horizonte.dono' });

  test('mudar a função e remover podem ser desfeitos', async ({ page, capture }) => {
    await open(page, '/equipe');
    const row = page.getByRole('listitem').filter({ hasText: 'vendedor@horizonte.test' });
    const notice = page.getByRole('status').filter({ hasText: 'Hugo Martins' });
    const options = page.getByRole('button', { name: 'Opções de Hugo Martins' });

    await options.click();
    await page.getByRole('menuitemradio', { name: 'Gestor' }).click();
    await expect(notice).toContainText('agora é Gestor');
    await expect(row).toContainText('Gestor');
    await capture('base-aviso-desfazer', { strict: true });
    await notice.getByRole('button', { name: 'Desfazer' }).click();
    await expect(notice).toContainText('voltou a ser Vendedor');
    await expect(row).toContainText('Vendedor');

    await options.click();
    await page.getByRole('menuitem', { name: 'Remover da equipe' }).click();
    await page.getByRole('button', { name: 'Confirmar remoção' }).click();
    await expect(notice).toContainText('foi removido');
    await expect(page.getByRole('button', { name: 'Reativar Hugo Martins' })).toBeVisible();
    await capture('base-removido');
    await notice.getByRole('button', { name: 'Desfazer' }).click();
    await expect(options).toBeVisible();
    await expect(page.getByRole('button', { name: 'Reativar Hugo Martins' })).toHaveCount(0);

    const link = page.getByRole('textbox', { name: 'Link de convite' });
    const before = await link.inputValue();
    await page.getByRole('button', { name: 'Gerar um link novo' }).click();
    await expect(link).not.toHaveValue(before);
  });

  test('mudança recusada explica o motivo e não anuncia sucesso', async ({ page }) => {
    await open(page, '/equipe');
    await page.getByRole('button', { name: 'Opções de Fábio Teixeira' }).click();
    await page.getByRole('menuitemradio', { name: 'Vendedor' }).click();
    await expect(page.getByRole('alert').filter({ hasText: 'pelo menos um dono' })).toBeVisible();
    await expect(page.getByText('agora é Vendedor')).toHaveCount(0);
  });
});
