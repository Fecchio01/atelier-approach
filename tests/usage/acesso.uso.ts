import { expect, open, signIn, test } from './support/fixtures';
import { account } from './support/personas';

test.describe('visitante', () => {
  test.use({ persona: null });

  test('entrada, cadastro e convite', async ({ page, capture }) => {
    await open(page, '/login');
    await capture('entrada');
    await page.getByLabel('E-mail').fill('ninguem@aurora.test');
    await page.getByLabel('Senha', { exact: true }).fill('senha-errada');
    await page.getByRole('button', { name: 'Entrar' }).click();
    await expect(page.getByRole('alert').filter({ hasText: 'não conferem' })).toBeVisible();
    await capture('entrada-senha-errada');
    await open(page, '/cadastro');
    await capture('cadastro');
    await open(page, '/convite/aurora-convite');
    await capture('convite');
  });

  // One visitor each: the page of a previous session may still be redirecting.
  for (const persona of ['aurora.gestor', 'horizonte.vendedor'] as const) {
    test(`entra com e-mail e senha (${persona})`, async ({ page }) => {
      await signIn(page, persona);
      await expect(page.getByText(account(persona).name.split(' ')[0]).first()).toBeAttached();
    });
  }
});

test.describe('empresa que ainda não terminou o cadastro', () => {
  test.use({ persona: 'nova.dono' });

  test('é levada à configuração inicial', async ({ page, capture }) => {
    await open(page, '/');
    await expect(page).toHaveURL(/\/configurar-empresa/);
    await capture('configurar-empresa');
  });
});
