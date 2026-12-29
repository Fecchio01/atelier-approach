import { expect, open, test } from './support/fixtures';

for (const role of ['dono', 'gestor', 'vendedor'] as const) {
  test.describe(role, () => {
    test.use({ persona: `aurora.${role}` });

    test(`equipe e configurações (${role})`, async ({ page, capture }) => {
      await open(page, '/equipe');
      await capture(`equipe-${role}`);
      await open(page, '/configuracoes');
      const tabs = page.getByRole('tab');
      await expect(tabs.first()).toBeVisible();
      for (let index = 0; index < await tabs.count(); index += 1) {
        await tabs.nth(index).click();
        await capture(`configuracoes-${role}-${index + 1}`);
      }
    });
  });
}
