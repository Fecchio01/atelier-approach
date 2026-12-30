import type { Page } from '@playwright/test';

import { baseURL } from './support/env';
import { expect, open, test } from './support/fixtures';
import { leadName } from './support/seed';

// Funnel rows with a published WhatsApp: a restaurant and a barber shop.
const cantina = leadName('aurora', 0);
const barber = leadName('aurora', 3);

const useTheme = (page: Page, theme: 'dark' | 'light') =>
  page.context().addCookies([{ name: 'arvello_theme', value: theme, url: baseURL }]);

async function openRecord(page: Page, name: string) {
  await open(page, '/crm');
  const record = page.getByRole('dialog', { name, exact: true });
  await expect(async () => {
    await page.getByRole('button', { name: `Abrir detalhes de ${name}`, exact: true }).click();
    await expect(record).toBeVisible({ timeout: 3_000 });
  }).toPass();
  return record;
}

async function openSettings(page: Page) {
  await open(page, '/configuracoes');
  await page.getByRole('tab', { name: 'Comercial' }).click();
  await page.getByRole('radio', { name: 'Mensagens' }).click();
}

const sentText = async (page: Page) => new URL((await page.getByRole('link', { name: 'Abrir no WhatsApp' }).getAttribute('href'))!).searchParams.get('text');

test.describe('vendedor', () => {
  test.use({ persona: 'aurora.vendedor' });

  test('escolhe a mensagem preenchida, ajusta e abre o WhatsApp, sem nada ser enviado', async ({ page, capture }) => {
    for (const theme of ['dark', 'light'] as const) {
      await useTheme(page, theme);
      const record = await openRecord(page, cantina);
      // The quick way stays one tap away, with no text.
      await expect(record.getByRole('link', { name: 'WhatsApp publicado' })).toHaveAttribute('href', 'https://wa.me/5521980001010');
      await record.getByRole('button', { name: 'Mensagens prontas' }).click();
      const messages = record.getByRole('region', { name: 'Mensagens prontas' });
      const text = messages.getByRole('textbox', { name: 'Mensagem' });
      await expect(text).toHaveValue(/Aqui é Elisa Moraes, da Aurora Climatização\./);
      await expect(text).toHaveValue(new RegExp(cantina));
      await expect(text).not.toHaveValue(/[{}]| {2}/);
      // Without the Darwin service configured, its button is not offered.
      await expect(messages.getByRole('button', { name: 'Sugerir com o Darwin' })).toHaveCount(0);
      await messages.scrollIntoViewIfNeeded();
      await capture(`mensagens-ficha-${theme}`, { strict: true });

      await text.fill('Oi! Texto & ajustado {por mim}\nsegunda linha 👋');
      await messages.getByRole('button', { name: 'Retorno sem resposta' }).click();
      await expect(text).toHaveValue(/há alguns dias/);
      await messages.getByRole('button', { name: 'Primeiro contato' }).click();
      await expect(text).toHaveValue('Oi! Texto & ajustado {por mim}\nsegunda linha 👋');
      expect(await sentText(page)).toBe('Oi! Texto & ajustado {por mim}\nsegunda linha 👋');

      const popup = page.waitForEvent('popup');
      await messages.getByRole('link', { name: 'Abrir no WhatsApp' }).click();
      await (await popup).close();
      // Opening with a message is a contact too: "Como foi?" waits for the person to come back.
      await expect.poll(() => page.evaluate(() => Object.values(localStorage).join(' '))).toContain(cantina);
      await page.evaluate(() => localStorage.clear());
    }
  });

  test('não tem onde criar nem arquivar mensagens', async ({ page }) => {
    await open(page, '/configuracoes');
    await page.getByRole('tab', { name: 'Comercial' }).click();
    await expect(page.getByRole('radio', { name: 'Serviços' })).toBeVisible();
    await expect(page.getByRole('radio', { name: 'Mensagens' })).toHaveCount(0);
    expect((await page.request.post('/api/message-templates', { data: { title: 'x', niche: '', body: 'y' } })).status()).toBe(403);
  });

  test('a sugestão do Darwin não apaga o texto, e a falha avisa', async ({ page, capture }) => {
    // The service is off in these tests: the two answers it would give are stood in here.
    await page.route('**/api/leads/*/messages', async (route) => {
      const response = await route.fetch();
      await route.fulfill({ json: { ...await response.json(), canSuggest: true } });
    });
    let works = false;
    await page.route('**/api/leads/*/messages/suggest', (route) => works
      ? route.fulfill({ json: { text: 'Oi! Posso te mostrar uma ideia rápida?' } })
      : route.fulfill({ status: 429, json: { error: 'O Darwin não conseguiu sugerir agora. Seu texto continua como estava.' } }));

    for (const theme of ['dark', 'light'] as const) {
      works = false;
      await useTheme(page, theme);
      const record = await openRecord(page, barber);
      await record.getByRole('button', { name: 'Mensagens prontas' }).click();
      const messages = record.getByRole('region', { name: 'Mensagens prontas' });
      const text = messages.getByRole('textbox', { name: 'Mensagem' });
      await text.fill('Meu texto');
      await messages.getByRole('button', { name: 'Sugerir com o Darwin' }).click();
      await expect(messages.getByRole('alert')).toHaveText(/Seu texto continua como estava/);
      await expect(text).toHaveValue('Meu texto');
      await messages.scrollIntoViewIfNeeded();
      await capture(`mensagens-darwin-falha-${theme}`, { strict: true });

      works = true;
      await messages.getByRole('button', { name: 'Sugerir com o Darwin' }).click();
      await expect(text).toHaveValue('Oi! Posso te mostrar uma ideia rápida?');
      await capture(`mensagens-darwin-sugestao-${theme}`, { strict: true });
      await messages.getByRole('button', { name: 'Voltar ao meu texto' }).click();
      await expect(text).toHaveValue('Meu texto');
    }
  });
});

test.describe('dono', () => {
  test('cria a mensagem do nicho sem digitar marcação, e ela aparece na ficha certa', async ({ page, capture, isMobile }) => {
    const title = `Para barbearias ${isMobile ? 'cel' : 'pc'}`;
    await useTheme(page, 'dark');
    await openSettings(page);
    await capture('mensagens-ajustes-dark', { strict: true });
    await page.getByRole('button', { name: 'Nova mensagem' }).click();
    const editor = page.getByRole('dialog', { name: 'Nova mensagem' });
    await editor.getByLabel('Nome da mensagem').fill(title);
    await editor.getByRole('combobox', { name: 'Nicho' }).fill('Barbearias');
    await editor.getByRole('textbox', { name: 'Texto' }).fill('Oi,');
    await editor.getByRole('button', { name: 'Inserir nome da empresa' }).click();
    await editor.getByRole('button', { name: 'Inserir cidade' }).click();
    await expect(editor.getByRole('textbox', { name: 'Texto' })).toHaveValue('Oi, {empresa} {cidade}');
    await expect(editor.getByTestId('message-preview')).toHaveText('Oi, Padaria Exemplo Campinas');
    await capture('mensagens-editor-dark', { strict: true });
    await editor.getByRole('button', { name: 'Salvar' }).click();
    await expect(editor).toBeHidden();
    await expect(page.getByText(title, { exact: true })).toBeVisible();

    const record = await openRecord(page, barber);
    await record.getByRole('button', { name: 'Mensagens prontas' }).click();
    const messages = record.getByRole('region', { name: 'Mensagens prontas' });
    // The niche's messages come first (the other device's scenario leaves one too).
    const chosen = messages.getByRole('group', { name: 'Escolha a mensagem' }).getByRole('button').first();
    await expect(chosen).toHaveText(/^Para barbearias/);
    await expect(chosen).toHaveAttribute('aria-pressed', 'true');
    await messages.getByRole('button', { name: title }).click();
    // The seed's addresses end in the city, which is one of the company's own.
    await expect(messages.getByRole('textbox', { name: 'Mensagem' })).toHaveValue(`Oi, ${barber} Campinas`);
  });

  test('arquiva um modelo inicial, desfaz, arquiva de novo e recupera', async ({ page, capture }) => {
    await useTheme(page, 'light');
    await openSettings(page);
    await capture('mensagens-ajustes-light', { strict: true });
    const archive = async () => {
      await page.getByRole('button', { name: 'Opções de Pergunta rápida' }).click();
      await page.getByRole('menuitem', { name: 'Arquivar' }).click();
    };
    await archive();
    await expect(page.getByRole('button', { name: 'Recuperar Pergunta rápida' })).toBeVisible();
    await page.getByRole('button', { name: 'Desfazer' }).click();
    await expect(page.getByRole('button', { name: 'Recuperar Pergunta rápida' })).toHaveCount(0);
    await archive();
    await openSettings(page);
    await expect(page.getByRole('button', { name: 'Recuperar Pergunta rápida' })).toBeVisible();
    await capture('mensagens-arquivadas-light', { strict: true });
    await page.getByRole('button', { name: 'Recuperar Pergunta rápida' }).click();
    await expect(page.getByRole('button', { name: 'Opções de Pergunta rápida' })).toBeVisible();

    await page.getByRole('button', { name: 'Opções de Primeiro contato' }).click();
    await page.getByRole('menuitem', { name: 'Editar' }).click();
    await capture('mensagens-editor-light', { strict: true });
    await expect(page.getByRole('dialog', { name: 'Editar mensagem' }).getByRole('textbox', { name: 'Texto' })).toHaveValue(/\{seu nome\}/);
  });
});
