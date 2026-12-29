import { expect, open, test } from './support/fixtures';

test.use({ persona: 'aurora.gestor' });

// The race this guards against (a screen drawn twice while it streams in) only shows with USAGE_BUILD.
test('abrir as telas muitas vezes nunca quebra a montagem', async ({ page, errors }) => {
  for (let round = 0; round < 12; round += 1) {
    for (const path of ['/', '/painel', '/configuracoes', '/crm', '/financeiro', '/equipe']) {
      await open(page, path);
      await page.waitForLoadState('load');
    }
  }
  expect(errors).toEqual([]);
});

test('salvar várias vezes seguidas sempre confirma', async ({ page }) => {
  for (let round = 0; round < 10; round += 1) {
    await open(page, '/metas');
    const weekly = page.getByRole('tabpanel', { name: 'Semanal' });
    await weekly.getByRole('spinbutton', { name: 'Meta para interesses' }).fill(String(40 + round));
    await weekly.getByRole('button', { name: 'Salvar metas' }).click();
    await expect(weekly.getByRole('status').filter({ hasText: /salva/ })).toBeVisible({ timeout: 15_000 });
  }
});
