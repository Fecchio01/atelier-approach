import { mkdirSync, readFileSync } from 'node:fs';
import path from 'node:path';
import type { Page } from '@playwright/test';

import { expect, open, test } from './support/fixtures';
import { baseURL, outputDir } from './support/env';
import { leadName } from './support/seed';

const useTheme = (page: Page, theme: 'dark' | 'light') => page.context().addCookies([{ name: 'arvello_theme', value: theme, url: baseURL }]);

/** Picks the export of the screen menu and keeps the file that arrives. */
async function exported(page: Page, device: string, ask: () => Promise<void>) {
  const download = page.waitForEvent('download');
  await ask();
  const file = await download;
  const folder = path.join(outputDir, 'arquivos', device);
  mkdirSync(folder, { recursive: true });
  const saved = path.join(folder, file.suggestedFilename());
  await file.saveAs(saved);
  return { name: file.suggestedFilename(), text: readFileSync(saved, 'utf8') };
}

const fromMenu = (page: Page, menu: string) => async () => {
  await page.getByRole('button', { name: menu }).click();
  await page.getByRole('menuitem', { name: 'Exportar para planilha' }).click();
};

async function fromSearch(page: Page, typed: string, action: string) {
  await page.keyboard.press(await page.evaluate(() => /Mac|iPhone|iPad/.test(navigator.platform)) ? 'Meta+k' : 'Control+k');
  await page.getByRole('combobox').fill(typed);
  await page.getByRole('option', { name: action }).click();
}

for (const theme of ['dark', 'light'] as const) {
  for (const role of ['dono', 'vendedor'] as const) {
    test.describe(`${role}, ${theme}`, () => {
      test.use({ persona: `aurora.${role}` });

      test(`exporta as três planilhas como a tela mostra (${role}, ${theme})`, async ({ page, capture }, info) => {
        await useTheme(page, theme);
        const device = info.project.name;

        await open(page, '/crm');
        await page.getByRole('searchbox', { name: 'Buscar empresas no funil' }).fill('padaria');
        await page.getByRole('button', { name: 'Mais ações do funil' }).click();
        await capture(`exportar-funil-menu-${role}-${theme}`);
        await page.keyboard.press('Escape');
        const companies = await exported(page, device, fromMenu(page, 'Mais ações do funil'));
        expect(companies.name).toMatch(/^Empresas - \d\d-\d\d-\d{4}\.csv$/);
        expect(companies.text.startsWith('\uFEFFEmpresa;Etapa;')).toBe(true);
        expect(companies.text.trim().split('\r\n')).toHaveLength(2);
        expect(companies.text).toContain(leadName('aurora', 6));
        await expect(page.getByText(`Planilha baixada: ${companies.name}`)).toBeVisible();
        await capture(`exportar-funil-baixada-${role}-${theme}`, { strict: true });
        expect(new URL(page.url()).pathname).toBe('/crm');

        await open(page, '/financeiro');
        const sales = await exported(page, device, fromMenu(page, 'Mais ações do financeiro'));
        expect(sales.name).toMatch(/^Vendas - .*\.csv$/);
        expect(sales.text).toContain('Valor de venda');
        expect(sales.text).toContain(';3500,00;890,00');
        // Not strict: the passing notice sits over the last lines of the page for a few seconds.
        await capture(`exportar-financeiro-${role}-${theme}`);

        await open(page, '/relatorios?period=month');
        const report = await exported(page, device, fromMenu(page, 'Mais ações dos relatórios'));
        expect(report.name).toMatch(/^Relatório - 01-.*\.csv$/);
        expect(report.text).toContain('Por canal');
        expect(report.text).toContain('Motivos de perda');
      });
    });
  }
}

test.describe('pela busca, sem sair da tela', () => {
  test('busca ⌘K leva os filtros da tela; fora dela, exporta tudo', async ({ page, capture }, info) => {
    await open(page, '/crm');
    await page.getByRole('searchbox', { name: 'Buscar empresas no funil' }).fill('padaria');
    await page.keyboard.press(await page.evaluate(() => /Mac|iPhone|iPad/.test(navigator.platform)) ? 'Meta+k' : 'Control+k');
    await page.getByRole('combobox').fill('exportar');
    await capture('exportar-busca');
    await page.keyboard.press('Escape');
    const filtered = await exported(page, info.project.name, () => fromSearch(page, 'exportar empresas', 'Exportar empresas para planilha'));
    expect(filtered.text.trim().split('\r\n')).toHaveLength(2);

    await open(page, '/equipe');
    const all = await exported(page, info.project.name, () => fromSearch(page, 'exportar empresas', 'Exportar empresas para planilha'));
    expect(all.text.trim().split('\r\n').length).toBeGreaterThan(10);
    expect(new URL(page.url()).pathname).toBe('/equipe');
  });

  test('os clientes ativos saem com a busca da lista deles', async ({ page }, info) => {
    await open(page, '/crm');
    await page.getByRole('tab', { name: /Clientes ativos/ }).click();
    await page.getByRole('searchbox', { name: 'Buscar clientes' }).fill('doceria');
    const clients = await exported(page, info.project.name, fromMenu(page, 'Mais ações do funil'));
    expect(clients.name).toMatch(/^Clientes - /);
    expect(clients.text.trim().split('\r\n')).toHaveLength(2);
  });

  test('avisa quando não há nada e quando falha, sem baixar arquivo', async ({ page, capture }) => {
    let downloads = 0;
    page.on('download', () => { downloads += 1; });
    await open(page, '/crm');
    await page.getByRole('searchbox', { name: 'Buscar empresas no funil' }).fill('nada disso existe');
    await fromMenu(page, 'Mais ações do funil')();
    await expect(page.getByText(/Nada para exportar/)).toBeVisible();
    await capture('exportar-vazio', { strict: true });

    await page.route('**/api/export', (route) => route.abort());
    await fromMenu(page, 'Mais ações do funil')();
    await expect(page.getByRole('dialog', { name: 'A planilha não saiu' })).toContainText('Sem conexão');
    await expect(page.getByText('Preparando a planilha…')).toBeHidden();
    await capture('exportar-erro', { strict: true });
    expect(downloads).toBe(0);
    await page.unroute('**/api/export');
    await page.getByRole('button', { name: 'Tentar de novo' }).click();
    await expect(page.getByText(/Nada para exportar/)).toBeVisible();
  });
});

for (const theme of ['dark', 'light'] as const) {
  test(`no celular, o arquivo é entregue pelo compartilhar, sem perder a tela (${theme})`, async ({ page, capture }, info) => {
    test.skip(info.project.name !== 'cel', 'só no celular');
    // The headless browser has no share sheet: this one records what it was given.
    await page.addInitScript(() => {
      const shared: { name: string; size: number; active: boolean }[] = [];
      Object.assign(window, { shared });
      Object.assign(navigator, {
        canShare: () => true,
        share: async ({ files }: { files: File[] }) => { shared.push({ name: files[0].name, size: files[0].size, active: navigator.userActivation.isActive }); }
      });
    });
    await useTheme(page, theme);
    await open(page, '/financeiro');
    await fromMenu(page, 'Mais ações do financeiro')();
    const ready = page.getByRole('dialog', { name: 'Planilha pronta' });
    await expect(ready).toContainText(/Vendas - .*\.csv/);
    await expect(page.getByText('Preparando a planilha…')).toBeHidden();
    await capture(`exportar-pronta-${theme}`, { strict: true });
    await ready.getByRole('button', { name: 'Salvar ou compartilhar' }).click();
    await expect(ready).toBeHidden();
    const shared = await page.evaluate(() => (window as unknown as { shared: { name: string; size: number; active: boolean }[] }).shared);
    expect(shared).toEqual([{ name: expect.stringMatching(/^Vendas - /), size: expect.any(Number), active: true }]);
    expect(new URL(page.url()).pathname).toBe('/financeiro');
  });
}
