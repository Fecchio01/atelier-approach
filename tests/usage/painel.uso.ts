import { expect, open, test } from './support/fixtures';

for (const role of ['dono', 'vendedor'] as const) {
  test.describe(role, () => {
    test.use({ persona: `aurora.${role}` });

    test(`painel, relatórios e financeiro (${role})`, async ({ page, capture }) => {
      await open(page, '/');
      await capture(`painel-${role}`);
      await open(page, '/relatorios');
      await capture(`relatorios-${role}`);
      await open(page, '/financeiro');
      await capture(`financeiro-${role}`);
    });
  });
}

test('o painel cabe na largura da tela', async ({ page, isMobile }) => {
  // Known defect: on a phone the dashboard scrolls sideways, which pushes the
  // bottom bar and the Darwin button out of reach. Remove this line once fixed.
  test.fail(isMobile, 'painel rola na horizontal no celular');
  await open(page, '/');
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), { timeout: 5_000 }).toBeLessThanOrEqual(1);
});
