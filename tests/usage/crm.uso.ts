import { expect, open, test } from './support/fixtures';
import { leadName } from './support/seed';

test('funil, busca, ações e clientes', async ({ page, capture }) => {
  await open(page, '/crm');
  await capture('crm-funil');

  await page.getByRole('textbox', { name: 'Buscar empresas no CRM' }).or(page.getByRole('searchbox', { name: 'Buscar empresas no CRM' })).fill('Padaria');
  await expect(page.getByRole('button', { name: `Abrir detalhes de ${leadName('aurora', 6)}` })).toBeVisible();
  await capture('crm-busca');

  await page.getByRole('tab', { name: 'Ações' }).click();
  await expect(page.getByRole('tabpanel').getByText('Enviar material pelo WhatsApp').first()).toBeVisible();
  await capture('crm-acoes');

  await page.getByRole('tab', { name: /Clientes ativos/ }).click();
  await expect(page.getByRole('tabpanel').getByText(leadName('aurora', 10)).first()).toBeVisible();
  await capture('crm-clientes');
});

test('ficha da empresa, aba por aba, e mudança de etapa', async ({ page, capture }, testInfo) => {
  // Each device moves its own company, so one run does not disturb the other.
  const name = leadName('aurora', testInfo.project.name === 'pc' ? 0 : 1);
  await open(page, '/crm');
  await page.getByRole('button', { name: `Abrir detalhes de ${name}`, exact: true }).click();
  const card = page.getByRole('dialog');
  await expect(card.getByText('Etapa e retorno')).toBeVisible();
  await capture('ficha-contato');

  for (const [tab, screen] of [['Histórico', 'historico'], ['Venda', 'venda'], ['Proposta', 'proposta'], ['Cadência', 'cadencia']]) {
    await card.getByRole('button', { name: tab, exact: true }).click();
    await capture(`ficha-${screen}`);
  }

  await card.getByRole('button', { name: 'Contato', exact: true }).click();
  await card.getByLabel('Mover para etapa').selectOption('IN_CONVERSATION');
  const saved = page.waitForResponse((response) => response.request().method() === 'PATCH' && response.url().includes('/api/leads/'));
  await card.getByRole('button', { name: 'Salvar alterações', exact: true }).click();
  expect((await saved).status()).toBe(200);
  await card.getByRole('button', { name: 'Fechar detalhes' }).click();
  await expect(card).toBeHidden();
});

test.describe('vendedor de outra empresa', () => {
  test.use({ persona: 'horizonte.vendedor' });

  test('vê só as empresas da própria conta', async ({ page, capture }) => {
    await open(page, '/crm');
    await expect(page.getByRole('button', { name: `Abrir detalhes de ${leadName('horizonte', 0)}` })).toBeVisible();
    await expect(page.getByText(leadName('aurora', 6))).toHaveCount(0);
    await capture('crm-funil-outra-empresa');
  });
});
