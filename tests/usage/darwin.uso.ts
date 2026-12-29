import { expect, open, test } from './support/fixtures';

test('tela do Darwin e conversa', async ({ page, capture }) => {
  await open(page, '/agentes');
  await capture('darwin');
  await open(page, '/metas');
  await page.getByRole('button', { name: /Abrir conversa com Darwin/ }).click();
  await expect(page.getByRole('log', { name: 'Conversa com Darwin' })).toBeVisible();
  await capture('darwin-conversa');
});
