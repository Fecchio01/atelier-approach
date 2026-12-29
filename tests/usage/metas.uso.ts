import type { Page } from '@playwright/test';
import { PDFDocument, StandardFonts } from 'pdf-lib';

import { expect, open, test } from './support/fixtures';

test('metas', async ({ page, capture }) => {
  await open(page, '/metas');
  await capture('metas');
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
  page.once('dialog', (dialog) => void dialog.accept());
  await batch.getByRole('button', { name: 'Remover lote' }).click();
  await expect(batch).toHaveCount(0);

  // The browser's back button brings back a page the app had already drawn.
  await page.goBack();
  await expect(page).toHaveURL(/\/metas$/);
  await expect.poll(() => monthlyProposals(page)).toBe(before);
  await capture('metas-depois-de-remover');
  expect(await samePage(), 'a página não pode ter sido recarregada').toBe(true);
});
