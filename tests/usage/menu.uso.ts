import { expect, open, test } from './support/fixtures';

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
