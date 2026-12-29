import type { Page } from '@playwright/test';
import sharp from 'sharp';

import { brandPalette } from '../../lib/brand-colors';
import { baseURL } from './support/env';
import { expect, open, test } from './support/fixtures';

/** A drawing in one colour on transparency, as a PNG. */
const logoFile = async (name: string, fill: string) => ({
  name: `${name}.png`,
  mimeType: 'image/png',
  buffer: await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="480" height="140"><circle cx="70" cy="70" r="52" fill="none" stroke="${fill}" stroke-width="22"/><path d="M160 108V32h26l36 44V32h26v76h-26l-36-44v44zM272 108l34-76h28l34 76h-30l-4-12h-30l-4 12zm40-32h18l-9-24z" fill="${fill}"/></svg>`)).png().toBuffer()
});

const brands = {
  padrao: { persona: 'arvello.dono', chosen: null },
  escura: { persona: 'aurora.dono', chosen: { primary: '#0b1f4d', secondary: '#f97316', ink: '#0b1220' } },
  clara: { persona: 'horizonte.dono', chosen: { primary: '#fde047', secondary: '#38bdf8', ink: '#ffffff' } }
} as const;

const useTheme = (page: Page, theme: 'dark' | 'light') =>
  page.context().addCookies([{ name: 'arvello_theme', value: theme, url: baseURL }]);
const variable = (page: Page, name: string) => page.evaluate((property) => getComputedStyle(document.documentElement).getPropertyValue(property).trim(), name);

async function openBrandSettings(page: Page) {
  await open(page, '/configuracoes');
  await page.getByRole('tab', { name: /Comercial/ }).click();
  await page.getByRole('radio', { name: 'Marca' }).click();
  const card = page.locator('section').filter({ has: page.getByRole('heading', { name: 'Cores e logo' }) }).last();
  await expect(card).toBeVisible();
  return card;
}

for (const [name, { persona, chosen }] of Object.entries(brands)) {
  test.describe(`marca ${name}`, () => {
    test.use({ persona });

    test(`escolher, salvar e ver a marca ${name} nos dois modos`, async ({ page, capture }) => {
      test.slow();
      let card = await openBrandSettings(page);
      if (chosen) {
        await card.getByLabel('Cor principal', { exact: true }).fill(chosen.primary);
        const add = card.getByRole('button', { name: 'Adicionar cor secundária' });
        if (await add.isVisible()) await add.click();
        await card.getByLabel('Cor secundária', { exact: true }).fill(chosen.secondary);
        await card.getByLabel('Arquivo da logo').setInputFiles(await logoFile(name, chosen.ink));
        await expect(card.getByRole('img', { name: 'Prévia da logo' })).toHaveCount(2);
        await card.scrollIntoViewIfNeeded();
        await capture(`marca-${name}-previa`);
        await card.getByRole('button', { name: 'Salvar marca' }).click();
        await expect(card.getByRole('status')).toHaveText('Marca salva.');
        await expect.poll(() => variable(page, '--brand-primary')).toBe(brandPalette(chosen.primary).dark.fill);
      }

      for (const theme of ['dark', 'light'] as const) {
        await useTheme(page, theme);
        // What the server sends, before any script runs: no flash of the default colours.
        const html = await (await page.request.get('/equipe')).text();
        const tag = html.match(/<html[^>]*>/)![0];
        if (chosen) expect(tag).toContain(`--brand-primary:${brandPalette(chosen.primary).dark.fill}`);
        else expect(tag).not.toContain('--brand-');

        card = await openBrandSettings(page);
        await card.scrollIntoViewIfNeeded();
        await capture(`marca-${name}-ajustes-${theme}`);
        await open(page, '/equipe');
        await capture(`marca-${name}-equipe-${theme}`, { strict: true });
        await open(page, '/painel');
        await capture(`marca-${name}-painel-${theme}`);
      }
      await open(page, '/crm');
      await capture(`marca-${name}-funil`);
    });
  });
}

test.describe('isolamento e permissão', () => {
  test.use({ persona: 'aurora.vendedor' });

  test('o vendedor vê a marca da própria empresa e não pode mudá-la', async ({ page, browser }) => {
    await open(page, '/equipe');
    const logo = page.locator('img.company-logo:visible').first();
    await expect(logo).toHaveAttribute('alt', 'Aurora Climatização');
    const src = (await logo.getAttribute('src'))!;
    expect((await page.request.get(src)).headers()['content-type']).toBe('image/png');
    await open(page, '/configuracoes');
    await expect(page.getByRole('heading', { name: 'Cores e logo' })).toHaveCount(0);

    // Another company cannot fetch it, and a visitor gets the default login.
    const context = await browser.newContext({ baseURL, storageState: undefined });
    const visitor = await context.newPage();
    await visitor.goto('/login');
    expect(await variable(visitor, '--brand-primary')).toBe('#a7d81a');
    await visitor.getByLabel('E-mail').fill('dono@arvello.test');
    await visitor.getByLabel('Senha', { exact: true }).fill('senha-dos-testes-de-uso');
    await visitor.getByRole('button', { name: 'Entrar' }).click();
    await visitor.waitForURL((url) => !url.pathname.startsWith('/login'));
    expect((await visitor.request.get(src)).status()).toBe(404);
    expect(await variable(visitor, '--brand-primary')).toBe('#a7d81a');
    await context.close();
  });
});

test.describe('primeiro cadastro', () => {
  test.use({ persona: 'estreia.dono' });

  test('cores e logo são opcionais e não somam passos', async ({ page, capture, isMobile }) => {
    await page.goto('/configurar-empresa');
    test.skip(!page.url().includes('configurar-empresa'), 'A empresa já foi configurada nesta execução.');
    await expect(page.getByText('1 de 5')).toBeVisible();
    await page.getByLabel('Nome da empresa').fill('Ateliê da Olga');
    await capture('marca-cadastro-fechado');
    await page.getByText('Cores e logo (opcional)').click();
    await page.getByLabel('Cor principal', { exact: true }).fill('#7c3aed');
    await capture('marca-cadastro-aberto');
    test.skip(isMobile, 'O cadastro é concluído uma vez, no computador.');
    const next = page.getByRole('button', { name: /Continuar|Criar empresa/ });
    await next.click();
    await page.getByLabel('Nicho').fill('Confecção');
    await page.getByLabel('O que vocês fazem').fill('Roupas sob medida');
    await next.click();
    await page.getByLabel('Tipos de empresa').fill('loja');
    await next.click();
    await next.click();
    await next.click();
    await page.getByRole('link', { name: 'Ver o que fazer hoje' }).click();
    await expect.poll(() => variable(page, '--brand-primary')).toBe(brandPalette('#7c3aed').dark.fill);
  });
});
