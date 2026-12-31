import { expect, open, test } from './support/fixtures';
import { companies } from './support/personas';

test('menu leva a outra área', async ({ page, capture, isMobile }) => {
  // The mobile bar is out of reach on the dashboard (see painel.uso.ts).
  await open(page, '/crm');
  if (isMobile) {
    await page.getByRole('button', { name: 'Mais opções' }).click();
    const drawer = page.getByRole('dialog', { name: 'Mais opções de navegação' });
    await expect(drawer).toBeVisible();
    await capture('menu-mais');
    await drawer.getByRole('link', { name: 'Metas', exact: true }).click();
  } else {
    await page.getByRole('navigation', { name: 'Navegação principal', exact: true }).getByRole('link', { name: 'Metas' }).click();
  }
  await expect(page).toHaveURL(/\/metas/);
});

test('a marca do item atual fica embaixo do ícone na barra do celular', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'só no celular');
  await open(page, '/crm');
  const current = page.getByRole('navigation', { name: 'Navegação principal mobile' }).getByRole('link', { name: 'Funil' });
  // An invalid position is dropped by the browser and the line lands on the left of the icon.
  await expect.poll(() => current.evaluate((element) => getComputedStyle(element).backgroundPosition)).toBe('50% calc(100% - 3px)');
});

test('o menu do Financeiro fica na linha do título, no celular e no computador', async ({ page, isMobile }) => {
  await open(page, '/financeiro');
  // The description goes under the title, never beside it, where it left the title with no room.
  await expect(page.getByRole('heading', { level: 1, name: 'Financeiro' })).toBeVisible();
  const title = (await page.getByRole('heading', { level: 1 }).boundingBox())!;
  const about = (await page.getByTestId('page-heading').getByText(/^Vendas e mensalidades/).boundingBox())!;
  expect(about.y).toBeGreaterThanOrEqual(title.y + title.height);
  const menu = (await page.getByRole('button', { name: 'Mais ações do financeiro' }).boundingBox())!;
  const middle = menu.y + menu.height / 2;
  if (isMobile) expect(middle > title.y && middle < title.y + title.height, 'mesma linha do título').toBe(true);
  else expect(menu.x).toBeGreaterThanOrEqual(title.x + title.width);
});

test('o Funil diz o nome da empresa acima do título', async ({ page }) => {
  await open(page, '/crm');
  await expect(page.getByTestId('page-heading').getByText(companies.aurora.name, { exact: true })).toBeVisible();
});
