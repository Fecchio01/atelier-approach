import type { Locator, Page } from '@playwright/test';
import { PrismaClient } from '@prisma/client';

import { expect, open, test } from './support/fixtures';
import { baseURL, usageDatabaseUrl } from './support/env';
import { leadName } from './support/seed';

const useTheme = (page: Page, theme: 'dark' | 'light') =>
  page.context().addCookies([{ name: 'arvello_theme', value: theme, url: baseURL }]);
const card = (page: Page, name: string) => page.getByRole('button', { name: `Abrir detalhes de ${name}`, exact: true });
const sheet = (page: Page, name: string) => page.getByRole('dialog', { name, exact: true });
const reasons = (page: Page) => page.getByRole('dialog', { name: 'Descartar empresa do funil?' });
const toast = (page: Page) => page.getByRole('status').filter({ has: page.getByRole('button', { name: 'Desfazer' }) });
const patched = (page: Page) => page.waitForResponse((response) => response.request().method() === 'PATCH' && response.url().includes('/api/leads/'));
const undone = (page: Page) => page.waitForResponse((response) => response.url().endsWith('/undo-move'));
const trash = (page: Page) => page.getByRole('region', { name: 'Lixeira', exact: true });

async function openCard(page: Page, name: string) {
  const window = sheet(page, name);
  // The first visit compiles the screen: a tap before it is interactive does nothing.
  await expect(async () => {
    await card(page, name).click();
    await expect(window).toBeVisible({ timeout: 3_000 });
  }).toPass();
  await expect(window.getByText('Carregando detalhes')).toHaveCount(0);
  return window;
}

/** Visible without scrolling anything. */
async function onScreen(page: Page, target: Locator) {
  await expect(target).toBeInViewport({ ratio: 1 });
  const box = (await target.boundingBox())!;
  expect(box.y + box.height).toBeLessThanOrEqual(page.viewportSize()!.height);
}

for (const theme of ['dark', 'light'] as const) {
  test(`ficha no modo ${theme}: o essencial no alto, seções, menu e motivo`, async ({ page, capture, isMobile }) => {
    await useTheme(page, theme);
    await open(page, '/crm');
    const name = leadName('aurora', 3);
    const window = await openCard(page, name);

    await onScreen(page, window.getByRole('heading', { name }));
    await onScreen(page, window.getByLabel('Mover para etapa'));
    await onScreen(page, window.getByRole('navigation', { name: 'Contato' }).getByRole('link', { name: 'WhatsApp publicado' }));
    await onScreen(page, window.getByText('Próxima ação', { exact: true }));
    // The sections stay on one line, and nothing scrolls sideways.
    const sections = window.getByRole('navigation', { name: 'Seções da ficha' }).getByRole('button');
    const tops = await sections.evaluateAll((buttons) => buttons.map((button) => Math.round(button.getBoundingClientRect().top)));
    expect(new Set(tops).size).toBe(1);
    expect(await window.getByTestId('lead-modal-scroll').evaluate((element) => element.scrollWidth - element.clientWidth)).toBeLessThanOrEqual(0);
    const surface = (await window.getByTestId('lead-modal-surface').boundingBox())!;
    if (isMobile) expect([surface.width, surface.height]).toEqual([390, 844]);
    else expect(Math.abs(surface.x + surface.width / 2 - 720)).toBeLessThan(2);
    await capture(`ficha-resumo-${theme}`, { strict: true });

    for (const [tab, screen] of [['Histórico', 'historico'], ['Venda', 'venda'], ['Proposta', 'proposta'], ['Cadência', 'cadencia']]) {
      await sections.filter({ hasText: tab }).click();
      await page.waitForLoadState('networkidle');
      await capture(`ficha-${screen}-${theme}`, { strict: true });
    }
    await sections.filter({ hasText: 'Resumo' }).click();

    await window.getByRole('button', { name: 'Criar ação' }).click();
    await capture(`ficha-nova-acao-${theme}`, { strict: true });
    await window.getByRole('button', { name: 'Fechar', exact: true }).click();

    await window.getByRole('button', { name: 'Mais opções' }).click();
    await capture(`ficha-menu-${theme}`);
    await window.getByRole('menuitem', { name: 'Devolver para pesquisa' }).click();
    const confirmation = window.getByRole('alertdialog', { name: 'Devolver empresa para pesquisa?' });
    await expect(confirmation.getByRole('button', { name: 'Cancelar' })).toBeFocused();
    await capture(`ficha-excluir-${theme}`);
    await page.keyboard.press('Escape');
    await expect(confirmation).toHaveCount(0);
    await expect(window).toBeVisible();

    await window.getByRole('button', { name: 'Descartar empresa', exact: true }).click();
    await expect(reasons(page)).toBeVisible();
    await capture(`ficha-motivo-${theme}`, { strict: true });
    await reasons(page).getByRole('button', { name: 'Outro' }).click();
    await capture(`ficha-motivo-outro-${theme}`, { strict: true });
    await reasons(page).getByRole('button', { name: 'Cancelar' }).click();
    await expect(window).toBeVisible();
    await expect(window.getByLabel('Mover para etapa')).toHaveValue('IN_CONVERSATION');
  });
}

test('mudar a etapa pela ficha oferece Desfazer sem cobrir botões', async ({ page, capture }) => {
  await open(page, '/crm');
  const name = leadName('aurora', 3);
  const window = await openCard(page, name);
  const stage = window.getByLabel('Mover para etapa');

  const saved = patched(page);
  await stage.selectOption('PROPOSAL');
  expect((await saved).status()).toBe(200);
  await expect(toast(page)).toContainText(`${name} foi para Proposta enviada`);
  await expect(stage).toHaveValue('PROPOSAL');
  // The notice has its own place under the content.
  const scroll = (await window.getByTestId('lead-modal-scroll').boundingBox())!;
  await expect.poll(async () => (await toast(page).getByRole('button', { name: 'Desfazer' }).boundingBox())!.y).toBeGreaterThanOrEqual(scroll.y + scroll.height);
  await capture('ficha-desfazer');

  const back = undone(page);
  // The notice before this one takes a moment to leave.
  await expect(toast(page).getByRole('button', { name: 'Desfazer' })).toHaveCount(1);
  await toast(page).getByRole('button', { name: 'Desfazer' }).click();
  expect((await back).status()).toBe(200);
  await expect(stage).toHaveValue('IN_CONVERSATION');
});

test('descartar em um toque pela ficha, pelo menu e pelo arraste, com motivo e Desfazer', async ({ page, capture, isMobile }) => {
  await open(page, '/crm');
  const name = leadName('aurora', 3);
  const window = await openCard(page, name);

  await window.getByRole('button', { name: 'Descartar empresa', exact: true }).click();
  let saved = patched(page);
  await reasons(page).getByRole('button', { name: 'Preço' }).click();
  expect((await saved).status()).toBe(200);
  await expect(window).toBeHidden();
  await expect(trash(page).getByRole('button', { name: `Abrir detalhes de ${name}` })).toContainText('Motivo: Preço');
  await trash(page).scrollIntoViewIfNeeded();
  await capture('ficha-lixeira-motivo');
  const reopened = await openCard(page, name);
  await expect(reopened.getByText('Motivo: Preço').first()).toBeVisible();
  await reopened.getByRole('button', { name: 'Histórico' }).click();
  await expect(reopened.getByRole('list', { name: 'Histórico de atividades' })).toContainText('Motivo: Preço');
  await capture('ficha-historico-motivo', { strict: true });
  // Recovering keeps the reason in the history.
  saved = patched(page);
  await reopened.getByLabel('Mover para etapa').selectOption('IN_CONVERSATION');
  expect((await saved).status()).toBe(200);
  await expect(reopened.getByRole('list', { name: 'Histórico de atividades' })).toContainText('Motivo: Preço');
  await reopened.getByRole('button', { name: 'Fechar detalhes' }).click();

  await page.getByRole('button', { name: `Opções de ${name}` }).click();
  await page.getByRole('menuitem', { name: 'Descartar (lixeira)' }).click();
  await reasons(page).getByRole('button', { name: 'Outro' }).click();
  await reasons(page).getByLabel('Qual motivo? (opcional)').fill('Vai fechar as portas');
  saved = patched(page);
  await reasons(page).getByRole('button', { name: 'Descartar empresa' }).click();
  expect((await saved).status()).toBe(200);
  await expect(trash(page)).toContainText('Motivo: Outro: Vai fechar as portas');
  let back = undone(page);
  // The notice before this one takes a moment to leave.
  await expect(toast(page).getByRole('button', { name: 'Desfazer' })).toHaveCount(1);
  await toast(page).getByRole('button', { name: 'Desfazer' }).click();
  expect((await back).status()).toBe(200);
  await expect(trash(page).getByRole('button', { name: `Abrir detalhes de ${name}` })).toHaveCount(0);

  if (isMobile) return;
  const box = (await card(page, name).boundingBox())!;
  await page.mouse.move(box.x + box.width / 2, box.y + 20);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width / 2 + 40, box.y + 60, { steps: 4 });
  const bin = (await page.locator('[data-drop-bar]').getByText('Descartar').boundingBox())!;
  await page.mouse.move(bin.x + bin.width / 2, bin.y + bin.height / 2, { steps: 12 });
  await page.mouse.up();
  await expect(reasons(page)).toBeVisible();
  saved = patched(page);
  await reasons(page).getByRole('button', { name: 'Sem perfil' }).click();
  expect((await saved).status()).toBe(200);
  await expect(trash(page).getByRole('button', { name: `Abrir detalhes de ${name}` })).toContainText('Motivo: Sem perfil');
  back = undone(page);
  // The notice before this one takes a moment to leave.
  await expect(toast(page).getByRole('button', { name: 'Desfazer' })).toHaveCount(1);
  await toast(page).getByRole('button', { name: 'Desfazer' }).click();
  expect((await back).status()).toBe(200);
});

test.describe('aparelho em outro fuso', () => {
  test.use({ timezoneId: 'Asia/Tokyo' });

  test('a reunião é sempre em horário de Brasília e aparece no funil e em Ações', async ({ page, capture }) => {
    await open(page, '/crm');
    const name = leadName('aurora', 7);
    const window = await openCard(page, name);
    const field = window.getByLabel('Data e hora da reunião');

    let saved = patched(page);
    await field.fill('2027-01-14T15:30');
    await window.getByRole('button', { name: 'Salvar data da reunião' }).click();
    expect((await saved).status()).toBe(200);
    await expect(window.getByText('14/01 às 15h30')).toBeVisible();
    await expect(field).toHaveValue('2027-01-14T15:30');
    const db = new PrismaClient({ datasources: { db: { url: usageDatabaseUrl() } } });
    try {
      expect((await db.lead.findFirstOrThrow({ where: { name } })).meetingAt).toEqual(new Date('2027-01-14T18:30:00.000Z'));
    } finally {
      await db.$disconnect();
    }
    await capture('ficha-reuniao', { strict: true });
    await window.getByRole('button', { name: 'Fechar detalhes' }).click();
    await expect(card(page, name)).toContainText('14/01 às 15h30');

    await page.getByRole('tab', { name: 'Ações' }).click();
    const item = page.getByRole('tabpanel').getByRole('listitem').filter({ hasText: name }).filter({ hasText: 'Reunião' });
    await expect(item).toContainText('15:30');
    // Changed over the actions list: it follows without reloading.
    await item.getByRole('link', { name }).click();
    saved = patched(page);
    await field.fill('2027-01-15T10:00');
    await window.getByRole('button', { name: 'Salvar data da reunião' }).click();
    expect((await saved).status()).toBe(200);
    await window.getByRole('button', { name: 'Fechar detalhes' }).click();
    await expect(item).toContainText('10:00');
    await capture('ficha-reuniao-acoes');
  });
});

test.describe('vendedor', () => {
  test.use({ persona: 'aurora.vendedor' });

  test('descarta, mas não tem o menu que apaga o histórico', async ({ page, capture }) => {
    await open(page, '/crm');
    const window = await openCard(page, leadName('aurora', 6));
    await expect(window.getByRole('button', { name: 'Descartar empresa' })).toBeVisible();
    await expect(window.getByRole('button', { name: 'Mais opções' })).toHaveCount(0);
    await capture('ficha-vendedor', { strict: true });
  });
});
