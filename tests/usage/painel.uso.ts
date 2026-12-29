import { open, test } from './support/fixtures';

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
