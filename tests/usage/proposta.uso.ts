import type { Page } from '@playwright/test';

import { expect, open, test } from './support/fixtures';
import { baseURL } from './support/env';
import { leadName } from './support/seed';

const useTheme = (page: Page, theme: 'dark' | 'light') =>
  page.context().addCookies([{ name: 'arvello_theme', value: theme, url: baseURL }]);
const sheet = (page: Page, name: string) => page.getByRole('dialog', { name, exact: true });

// A seller, who may make proposals.
test.use({ persona: 'aurora.vendedor' });

for (const [theme, index] of [['dark', 3], ['light', 5]] as const) {
  test(`proposta no modo ${theme}: do botão na ficha ao PDF`, async ({ page, capture, isMobile }) => {
    await useTheme(page, theme);
    await open(page, '/crm');
    // Each device has its own run of the same database: a company per theme and device.
    const name = leadName('aurora', isMobile ? index + 1 : index);
    const window = sheet(page, name);
    await expect(async () => {
      await page.getByRole('button', { name: `Abrir detalhes de ${name}`, exact: true }).click();
      await expect(window).toBeVisible({ timeout: 3_000 });
    }).toPass();

    const make = window.getByRole('button', { name: 'Fazer proposta' });
    await expect(make).toBeInViewport({ ratio: 1 });
    await capture(`proposta-ficha-${theme}`, { strict: true });
    await make.click();

    const form = window.getByRole('region', { name: 'Fazer proposta' });
    await form.getByRole('checkbox', { name: 'Site institucional' }).check();
    await form.getByRole('checkbox', { name: 'Atendimento por WhatsApp' }).check();
    await form.getByLabel('Preço nesta proposta: Site institucional').fill('2.999,90');
    await form.getByLabel('Quantidade: Atendimento por WhatsApp').fill('2');
    await expect(form.getByText('No catálogo: R$ 3.500,00')).toBeVisible();
    await form.getByLabel('Prazo').fill('15 dias após a aprovação');
    await form.getByLabel('Condições e observações').fill('Pagamento em duas vezes 🚀\nSuporte por WhatsApp incluso.');
    await capture(`proposta-criar-${theme}`, { strict: true });

    await form.getByRole('button', { name: 'Ver prévia' }).click();
    const preview = window.getByRole('article', { name: 'Prévia da proposta' });
    await expect(preview).toContainText('R$ 2.999,90');
    await expect(preview).toContainText('R$ 1.780,00 por mês');
    await expect(preview).not.toContainText('3.500');
    await capture(`proposta-previa-${theme}`, { strict: true });

    await window.getByRole('button', { name: 'Salvar proposta' }).click();
    await expect(window.getByText('Versão 1 salva como rascunho')).toBeVisible();
    await capture(`proposta-salva-${theme}`, { strict: true });

    await window.getByRole('button', { name: 'Marcar como pronta' }).click();
    await expect(window.getByText('Pronta para enviar', { exact: true })).toBeVisible();

    const link = window.getByRole('link', { name: 'Baixar PDF' });
    const pdf = await page.request.get((await link.getAttribute('href'))!);
    expect(pdf.headers()['content-type']).toBe('application/pdf');

    // Editing makes a new version and leaves the first as it was.
    await window.getByRole('button', { name: 'Editar' }).click();
    await expect(form.getByLabel('Preço nesta proposta: Site institucional')).toHaveValue('2.999,90');
    await form.getByLabel('Preço nesta proposta: Site institucional').fill('2.500,00');
    await form.getByRole('button', { name: 'Ver prévia' }).click();
    await window.getByRole('button', { name: 'Salvar proposta' }).click();
    await expect(window.getByText('Versão 2 salva como rascunho')).toBeVisible();
    await expect(window.getByText('R$ 2.999,90').first()).toBeVisible();
    await capture(`proposta-versoes-${theme}`, { strict: true });

    // The card of the funnel shows the value of the newest version.
    await window.getByRole('button', { name: 'Fechar detalhes' }).click();
    await expect(page.getByRole('button', { name: `Abrir detalhes de ${name}`, exact: true })).toContainText('R$ 2.500 + R$ 1.780/mês');
  });
}

test('pela busca: escolhe a empresa e abre direto na criação', async ({ page, capture, isMobile }) => {
  await open(page, '/equipe');
  const search = page.getByRole('dialog', { name: 'Busca' });
  const trigger = isMobile
    ? page.getByRole('navigation', { name: 'Navegação principal mobile' }).getByRole('button', { name: 'Buscar' })
    : page.locator('aside').getByRole('button', { name: /^Buscar/ });
  const pick = async () => {
    await expect(async () => {
      await trigger.click({ timeout: 2_000 });
      await expect(search.getByRole('combobox')).toBeFocused({ timeout: 2_000 });
    }).toPass();
    await search.getByRole('combobox').fill('proposta');
    await search.getByRole('option', { name: 'Fazer proposta' }).click();
    await search.getByRole('combobox', { name: 'Empresa da proposta' }).fill('sorriso');
    await capture('proposta-busca', { strict: true });
    await search.getByRole('option', { name: new RegExp(leadName('aurora', 1)) }).click();
  };
  await pick();
  const window = sheet(page, leadName('aurora', 1));
  await expect(window.getByRole('region', { name: 'Fazer proposta' })).toBeVisible();
  await capture('proposta-pela-busca', { strict: true });

  // Already in the funnel: the same choice opens the record without leaving the screen.
  await window.getByRole('button', { name: 'Fechar detalhes' }).click();
  if (isMobile) return;
  await pick();
  await expect(window.getByRole('region', { name: 'Fazer proposta' })).toBeVisible();
});
