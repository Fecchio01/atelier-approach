import type { Page } from '@playwright/test';

import { expect, open, test } from './support/fixtures';
import { leadName } from './support/seed';

/** What the browser reports when the person switches to another app and comes back. */
async function visibility(page: Page, state: 'hidden' | 'visible') {
  await page.evaluate((value) => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => value });
    document.dispatchEvent(new Event('visibilitychange'));
  }, state);
}
// Longer than the shortest absence that counts.
const away = 3_200;

async function openWhatsApp(page: Page, name: string) {
  const card = page.getByRole('dialog').first();
  // The first visit compiles the screen: a tap before it is interactive does nothing.
  await expect(async () => {
    await page.getByRole('button', { name: `Abrir detalhes de ${name}`, exact: true }).click();
    await expect(card).toBeVisible({ timeout: 3_000 });
  }).toPass();
  const popup = page.waitForEvent('popup');
  await card.getByRole('link', { name: 'WhatsApp publicado' }).click();
  await (await popup).close();
}

const question = (page: Page) => page.getByRole('dialog', { name: 'Como foi?' });

test('como foi: volta do WhatsApp, registra com um toque e desfaz', async ({ page, capture, context }, testInfo) => {
  const phone = testInfo.project.name === 'cel';
  const name = leadName('aurora', phone ? 6 : 3);

  for (const theme of ['dark', 'light']) {
    await context.addCookies([{ name: 'arvello_theme', value: theme, url: testInfo.project.use.baseURL! }]);
    await open(page, '/crm');
    await openWhatsApp(page, name);
    await expect(question(page)).toBeHidden();
    await visibility(page, 'hidden');
    await page.waitForTimeout(away);
    await visibility(page, 'visible');
    await expect(question(page)).toBeVisible();
    await expect(question(page)).toContainText(name);
    await capture(`contato-como-foi-${theme}`, { strict: true });
    await question(page).getByRole('button', { name: 'Data e anotação (opcional)' }).click();
    await capture(`contato-detalhes-${theme}`, { strict: true });

    const saved = page.waitForResponse((response) => response.url().endsWith('/api/contacts'));
    await question(page).getByRole('button', { name: /^Sem resposta/ }).click();
    expect((await saved).status()).toBe(201);
    await expect(page.getByText(/Registrado\. Retorno:/)).toBeVisible();
    await capture(`contato-registrado-${theme}`);

    const undone = page.waitForResponse((response) => response.request().method() === 'DELETE');
    await page.getByRole('button', { name: 'Desfazer' }).click();
    expect((await undone).status()).toBe(200);
    await expect(page.getByText('Registro desfeito.')).toBeVisible();
    await page.getByRole('button', { name: 'Fechar detalhes' }).click();
  }
});

test('como foi: só depois de sair, sobrevive ao recarregamento e pode ser dispensada', async ({ page }) => {
  await open(page, '/crm');
  await openWhatsApp(page, leadName('aurora', 9));
  await page.reload();
  await page.waitForTimeout(away);
  await expect(question(page)).toBeHidden();

  await openWhatsApp(page, leadName('aurora', 9));
  await visibility(page, 'hidden');
  await page.waitForTimeout(away);
  await page.reload();
  await expect(question(page)).toBeVisible();
  await question(page).getByRole('button', { name: 'Agora não' }).click();
  await page.reload();
  await page.waitForTimeout(1_000);
  await expect(question(page)).toBeHidden();
});
