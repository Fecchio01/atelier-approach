import { expect, open, test } from './support/fixtures';

// The other scenarios run without 3D and with less motion, and then the model is never fetched.
test.use({
  contextOptions: { reducedMotion: 'no-preference' },
  launchOptions: { executablePath: process.env.CHROMIUM_PATH || undefined, args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] }
});

test('o Darwin em 3D só é baixado na tela dele', async ({ page, capture }) => {
  const model: string[] = [];
  // By content, since a finished build names its files by hash.
  page.on('response', async (response) => {
    if (!/\.js(\?|$)/.test(response.url())) return;
    const code = await response.text().catch(() => '');
    if (code.includes('WebGLRenderer')) model.push(new URL(response.url()).pathname);
  });
  for (const path of ['/', '/painel', '/crm', '/pesquisa', '/metas', '/financeiro', '/relatorios', '/equipe', '/configuracoes']) {
    await open(page, path);
    await page.waitForLoadState('networkidle', { timeout: 5_000 }).catch(() => {});
  }
  // Neither the conversation nor the search brings it in.
  await page.getByRole('button', { name: /^Abrir conversa com Darwin/ }).first().click();
  await expect(page.getByRole('log', { name: 'Conversa com Darwin' })).toBeVisible();
  await page.waitForTimeout(2000);
  expect(model, 'fora da tela do Darwin').toEqual([]);

  await page.getByRole('button', { name: 'Fechar conversa' }).click();
  await open(page, '/agentes');
  await expect.poll(() => model.length, { message: 'na tela do Darwin' }).toBeGreaterThan(0);
  await expect(page.locator('canvas').first()).toBeVisible();
  await page.waitForTimeout(3000);
  await capture('darwin-3d');
});
