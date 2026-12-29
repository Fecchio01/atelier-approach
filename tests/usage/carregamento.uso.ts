import { expect, open, test } from './support/fixtures';

test.use({ persona: 'aurora.gestor' });

// The race this guards against (a screen drawn twice while it streams in) only shows with USAGE_BUILD.
test('abrir as telas muitas vezes nunca quebra a montagem', async ({ page, errors }) => {
  for (let round = 0; round < 12; round += 1) {
    for (const path of ['/', '/configuracoes', '/crm', '/financeiro', '/equipe']) {
      await open(page, path);
      await page.waitForLoadState('load');
    }
  }
  expect(errors).toEqual([]);
});
