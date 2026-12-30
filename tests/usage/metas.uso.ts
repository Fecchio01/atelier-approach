import type { Page } from '@playwright/test';
import { PDFDocument, StandardFonts } from 'pdf-lib';

import { expect, open, test } from './support/fixtures';

for (const theme of ['dark', 'light'] as const) {
  for (const role of ['dono', 'vendedor'] as const) {
    test.describe(`${role}, ${theme}`, () => {
      test.use({ persona: `aurora.${role}` });

      test(`metas (${role}, ${theme})`, async ({ page, capture }) => {
        await page.context().addCookies([{ name: 'arvello_theme', value: theme, domain: '127.0.0.1', path: '/' }]);
        await open(page, '/metas');
        const weekly = page.getByRole('tabpanel', { name: 'Semanal' });
        await expect(weekly.getByRole('button', { name: 'Salvar metas' })).toHaveCount(role === 'dono' ? 1 : 0);
        await expect(weekly.getByRole('textbox', { name: 'Meta para receita de vendas' })).toHaveCount(role === 'dono' ? 1 : 0);
        await capture(`metas-${role}-${theme}`, { strict: true });
        await page.getByRole('button', { name: 'Opções das metas semanais' }).click();
        await expect(page.getByRole('menuitem', { name: 'Importar metas de PDF' })).toHaveCount(role === 'dono' ? 1 : 0);
        await expect(page.getByRole('menuitem', { name: 'Encerrar ciclo' })).toHaveCount(role === 'dono' ? 1 : 0);
        await capture(`metas-${role}-menu-${theme}`);
        if (role === 'vendedor') return;
        // A full page capture resizes the window, which closes the menu: open it again.
        await page.keyboard.press('Escape');
        await page.getByRole('button', { name: 'Opções das metas semanais' }).click();
        await page.getByRole('menuitem', { name: 'Importar metas de PDF' }).click();
        await expect(weekly.getByRole('heading', { name: 'Importar metas de PDF' })).toBeVisible();
        await capture(`metas-importar-${theme}`, { strict: true });
        await page.getByRole('button', { name: 'Opções das metas semanais' }).click();
        await page.getByRole('menuitem', { name: 'Encerrar ciclo' }).click();
        await expect(page.getByRole('dialog', { name: 'Encerrar ciclo semanal?' })).toBeVisible();
        await capture(`metas-encerrar-${theme}`, { strict: true });
        await page.getByRole('button', { name: 'Cancelar' }).click();
        await page.getByRole('tab', { name: 'Mensal', exact: true }).click();
        await capture(`metas-mensal-${theme}`, { strict: true });
        await page.getByRole('tabpanel', { name: 'Mensal' }).getByRole('button', { name: 'Editar Vídeos publicados' }).click();
        await capture(`metas-indicador-${theme}`, { strict: true });
        // Leave the choice as it was for the scenarios that follow.
        await page.getByRole('tab', { name: 'Semanal', exact: true }).click();
      });
    });
  }
}

test('salvar uma meta junto dos campos vale no painel', async ({ page }) => {
  await open(page, '/metas');
  const weekly = page.getByRole('tabpanel', { name: 'Semanal' });
  await weekly.getByRole('spinbutton', { name: 'Meta para interesses' }).fill('11');
  await weekly.getByRole('button', { name: 'Salvar metas' }).click();
  await expect(weekly.getByRole('status').filter({ hasText: /salv/i })).toBeVisible();
  await open(page, '/painel');
  await page.getByText(/^Ver as outras \d+ metas/).first().click();
  await expect(page.getByText(/\d+ de 11$/).first()).toBeVisible();
});

/** A results report covering the running month, from day 1 to today in Brasília. */
async function resultsPdf(proposals: number) {
  const today = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric' }).format(new Date());
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const sheet = pdf.addPage();
  [`Período: 01/${today.slice(3)} a ${today}`, `Propostas enviadas: ${proposals}`]
    .forEach((line, index) => sheet.drawText(line, { x: 50, y: 750 - index * 30, size: 14, font }));
  return Buffer.from(await pdf.save());
}

/** Goes through the menu, as a person would, without loading the page again. */
async function goTo(page: Page, isMobile: boolean, name: 'Metas' | 'Relatórios') {
  const link = page.getByRole('navigation', { name: 'Navegação principal', exact: true }).getByRole('link', { name, exact: true });
  if (isMobile && !(await link.isVisible())) {
    await page.getByRole('button', { name: 'Mais opções' }).click();
    await page.getByRole('dialog', { name: 'Mais opções de navegação' }).getByRole('link', { name, exact: true }).click();
  } else {
    await link.click();
  }
  await expect(page).toHaveURL(new RegExp(name === 'Metas' ? '/metas$' : '/relatorios$'));
}

/** Proposals sent in the monthly cycle, as written on the goals screen. */
async function monthlyProposals(page: Page) {
  await page.getByRole('tab', { name: 'Mensal', exact: true }).click();
  const value = page.getByRole('tabpanel', { name: 'Mensal' }).getByLabel(/^Propostas enviadas: \d+ de /);
  await expect(value).toBeVisible();
  return Number((await value.getAttribute('aria-label'))!.match(/: (\d+) de/)![1]);
}

test('metas se atualiza sem recarregar depois de importar e de remover o lote', async ({ page, capture, isMobile }, testInfo) => {
  const fileName = `resultados-${testInfo.project.name}.pdf`;
  await open(page, '/metas');
  // Lost if the page is ever loaded again.
  await page.evaluate(() => { (window as unknown as { samePage: boolean }).samePage = true; });
  const samePage = () => page.evaluate(() => (window as unknown as { samePage?: boolean }).samePage === true);
  const before = await monthlyProposals(page);

  await goTo(page, isMobile, 'Relatórios');
  await page.getByLabel('Importar resultados de PDF').setInputFiles({ name: fileName, mimeType: 'application/pdf', buffer: await resultsPdf(7) });
  await expect(page.getByLabel('Valor realizado 1')).toHaveValue('7');
  await capture('relatorios-importar-revisao');
  await page.getByRole('button', { name: 'Salvar resultados revisados' }).click();
  const batch = page.getByRole('listitem').filter({ hasText: fileName });
  await expect(batch).toBeVisible();
  await capture('relatorios-importado');

  await goTo(page, isMobile, 'Metas');
  expect(await monthlyProposals(page)).toBe(before + 7);
  await capture('metas-depois-de-importar');

  await goTo(page, isMobile, 'Relatórios');
  await batch.getByRole('button', { name: 'Remover lote' }).click();
  await expect(page.getByRole('dialog', { name: 'Remover este lote?' })).toBeVisible();
  await capture('relatorios-remover-lote', { strict: true });
  // Going back before the app has redrawn itself would race the refresh.
  const redrawn = page.waitForResponse((response) => response.request().headers().rsc === '1' && new URL(response.url()).pathname === '/relatorios', { timeout: 60_000 });
  await page.getByRole('button', { name: 'Confirmar remoção do lote' }).click();
  await redrawn;
  await expect(batch).toHaveCount(0);

  // The browser's back button brings back a page the app had already drawn.
  await page.goBack();
  await expect(page).toHaveURL(/\/metas$/);
  await expect.poll(() => monthlyProposals(page)).toBe(before);
  await capture('metas-depois-de-remover');
  expect(await samePage(), 'a página não pode ter sido recarregada').toBe(true);
});

test('um número mal escrito é recusado e a meta guardada continua', async ({ page, capture }) => {
  await open(page, '/metas');
  const weekly = page.getByRole('tabpanel', { name: 'Semanal' });
  const field = weekly.getByRole('spinbutton', { name: 'Meta para reuniões' });
  const saved = weekly.getByRole('status').filter({ hasText: /meta semanal da equipe salva/i });
  await field.fill('7');
  await weekly.getByRole('button', { name: 'Salvar metas' }).click();
  await expect(saved).toBeVisible();

  await field.fill('');
  await field.pressSequentially('1e');
  await weekly.getByRole('spinbutton', { name: 'Meta para interesses' }).fill('12');
  await weekly.getByRole('button', { name: 'Salvar metas' }).click();

  await expect(weekly.getByText('Escreva só números.')).toBeVisible();
  await capture('metas-numero-invalido', { strict: true });
  await open(page, '/metas');
  await expect(field).toHaveValue('7');
});
