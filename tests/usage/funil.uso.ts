import { mkdirSync } from 'node:fs';
import path from 'node:path';
import type { CDPSession, Locator, Page } from '@playwright/test';
import { PrismaClient } from '@prisma/client';

import { expect, open, test } from './support/fixtures';
import { baseURL, outputDir, usageDatabaseUrl } from './support/env';
import { leadName } from './support/seed';

const useTheme = (page: Page, theme: 'dark' | 'light') =>
  page.context().addCookies([{ name: 'arvello_theme', value: theme, url: baseURL }]);

const column = (page: Page, name: string) => page.getByRole('region', { name: 'Funil', exact: true }).getByRole('region', { name, exact: true });
const card = (page: Page, name: string) => page.getByRole('button', { name: `Abrir detalhes de ${name}`, exact: true });
const toast = (page: Page) => page.getByRole('status').filter({ has: page.getByRole('button', { name: 'Desfazer' }) });
const moved = (page: Page) => page.waitForResponse((response) => response.request().method() === 'PATCH' && response.url().includes('/api/leads/'));

/** A capture of exactly what is on screen: the audit would scroll, which a held card does not allow. */
async function shot(page: Page, device: string, name: string) {
  const folder = path.join(outputDir, device);
  mkdirSync(folder, { recursive: true });
  await page.screenshot({ path: path.join(folder, `${name}.png`), scale: 'css', style: 'nextjs-portal { display: none }' });
}

async function centre(target: Locator) {
  const box = (await target.boundingBox())!;
  return { x: box.x + box.width / 2, y: box.y + Math.min(box.height / 2, 40) };
}

/** A finger on the screen. Playwright only taps, so the touches go through the browser protocol. */
async function finger(page: Page) {
  const session: CDPSession = await page.context().newCDPSession(page);
  let at = { x: 0, y: 0 };
  const send = (type: 'touchStart' | 'touchMove' | 'touchEnd', point?: { x: number; y: number }) =>
    session.send('Input.dispatchTouchEvent', { type, touchPoints: point ? [point] : [] });
  return {
    async down(point: { x: number; y: number }) { at = point; await send('touchStart', point); },
    async move(to: { x: number; y: number }, steps = 8) {
      const from = at;
      for (let step = 1; step <= steps; step += 1) {
        at = { x: from.x + (to.x - from.x) * step / steps, y: from.y + (to.y - from.y) * step / steps };
        await send('touchMove', at);
        await page.waitForTimeout(16);
      }
    },
    up: () => send('touchEnd')
  };
}

for (const theme of ['dark', 'light'] as const) {
  test(`funil, menus, ações, clientes e lixeira no modo ${theme}`, async ({ page, capture }) => {
    if (theme === 'light') await useTheme(page, 'light');
    await open(page, '/crm');
    await expect(card(page, leadName('aurora', 6))).toBeVisible();
    await capture(`funil-${theme}`, { strict: true });

    await page.getByRole('button', { name: `Opções de ${leadName('aurora', 6)}` }).click();
    await expect(page.getByRole('menuitem', { name: 'Abrir ficha' })).toBeFocused();
    await capture(`funil-menu-cartao-${theme}`);
    await page.keyboard.press('Escape');

    await page.getByRole('button', { name: 'Filtrar e ordenar' }).click();
    await capture(`funil-menu-filtros-${theme}`);
    // The audit scrolls the page, which closes a menu: open it again.
    await page.keyboard.press('Escape');
    await page.evaluate(() => new Promise((done) => setTimeout(done, 300)));
    await page.getByRole('button', { name: 'Filtrar e ordenar' }).click();
    await page.getByRole('menuitemradio', { name: 'Sem próxima ação' }).click();
    await expect(card(page, leadName('aurora', 7))).toBeHidden();
    await capture(`funil-filtrado-${theme}`, { strict: true });
    await page.getByRole('button', { name: /remover filtro/ }).click();

    await page.getByRole('region', { name: 'Lixeira', exact: true }).scrollIntoViewIfNeeded();
    await shot(page, test.info().project.name, `funil-lixeira-${theme}`);
    await page.getByRole('button', { name: 'Esvaziar lixeira' }).click();
    await expect(page.getByRole('alertdialog', { name: 'Esvaziar lixeira?' })).toBeVisible();
    await capture(`funil-esvaziar-${theme}`, { strict: true });
    await page.getByRole('button', { name: 'Cancelar', exact: true }).click();

    await page.getByRole('tab', { name: 'Ações' }).click();
    await expect(page.getByRole('tabpanel').getByText('Enviar material pelo WhatsApp').first()).toBeVisible();
    await capture(`funil-acoes-${theme}`, { strict: true });
    await page.getByRole('button', { name: 'Nova ação' }).first().click();
    await capture(`funil-nova-acao-${theme}`, { strict: true });
    await page.getByRole('form', { name: 'Nova ação' }).getByRole('button', { name: 'Fechar' }).click();
    await page.getByRole('button', { name: 'Calendário' }).click();
    await capture(`funil-calendario-${theme}`, { strict: true });

    await page.getByRole('tab', { name: /Clientes ativos/ }).click();
    await expect(page.getByRole('tabpanel').getByText(leadName('aurora', 10)).first()).toBeVisible();
    await capture(`funil-clientes-${theme}`, { strict: true });
    await page.getByRole('button', { name: 'Adicionar cliente' }).click();
    await capture(`funil-adicionar-cliente-${theme}`, { strict: true });
    await page.getByRole('dialog').getByRole('button', { name: 'Fechar' }).click();

    await page.getByRole('tab', { name: 'Funil' }).click();
    await card(page, leadName('aurora', 6)).click();
    await expect(page.getByRole('dialog').getByRole('navigation', { name: 'Seções da ficha' })).toBeVisible();
    await capture(`funil-ficha-${theme}`);
  });
}

test('arrastar move, Desfazer volta e Esc cancela', async ({ page, isMobile }) => {
  const device = test.info().project.name;
  const name = leadName('aurora', isMobile ? 4 : 3);
  for (const theme of ['light', 'dark'] as const) {
    await useTheme(page, theme);
    await open(page, '/crm');
    const from = await centre(card(page, name));
    if (isMobile) {
      const touch = await finger(page);
      await card(page, name).scrollIntoViewIfNeeded();
      const start = await centre(card(page, name));
      await touch.down(start);
      await page.waitForTimeout(400);
      // Holding near the right edge brings the next column in.
      await touch.move({ x: 380, y: start.y + 20 });
      await expect.poll(() => page.getByTestId('crm-funnel-scroller').evaluate((element) => element.scrollLeft)).toBeGreaterThan(400);
      await touch.move({ x: 200, y: start.y + 30 });
      await expect(page.getByTestId('crm-drag-ghost')).toBeVisible();
      await shot(page, device, `funil-arrastando-${theme}`);
      const bar = page.locator('[data-drop-bar]').getByText('Sem resposta');
      await touch.move(await centre(bar));
      await shot(page, device, `funil-arrastando-barra-${theme}`);
      const saved = moved(page);
      await touch.up();
      expect((await saved).status()).toBe(200);
      await expect(page.getByRole('region', { name: 'Sem resposta', exact: true }).getByRole('button', { name: `Abrir detalhes de ${name}` })).toHaveCount(1);
    } else {
      await page.mouse.move(from.x, from.y);
      await page.mouse.down();
      await page.mouse.move(from.x + 40, from.y + 20, { steps: 4 });
      await expect(page.getByTestId('crm-drag-ghost')).toBeVisible();
      await page.keyboard.press('Escape');
      await expect(page.getByTestId('crm-drag-ghost')).toHaveCount(0);
      await page.mouse.up();
      await expect(page.getByRole('dialog')).toHaveCount(0);

      await page.mouse.move(from.x, from.y);
      await page.mouse.down();
      const target = await centre(column(page, 'Proposta enviada'));
      await page.mouse.move(target.x, target.y + 120, { steps: 12 });
      // The card follows the pointer from where it was taken.
      const ghost = (await page.getByTestId('crm-drag-ghost').boundingBox())!;
      expect(target.x).toBeGreaterThan(ghost.x);
      expect(target.x).toBeLessThan(ghost.x + ghost.width);
      await shot(page, device, `funil-arrastando-${theme}`);
      const saved = moved(page);
      await page.mouse.up();
      await expect(column(page, 'Proposta enviada').getByRole('button', { name: `Abrir detalhes de ${name}` })).toHaveCount(1);
      expect((await saved).status()).toBe(200);
    }
    await expect(toast(page)).toContainText(`${name} foi para`);
    await shot(page, device, `funil-desfazer-${theme}`);
    const undone = page.waitForResponse((response) => response.url().endsWith('/undo-move'));
    await toast(page).getByRole('button', { name: 'Desfazer' }).click();
    expect((await undone).status()).toBe(200);
    await expect(column(page, 'Em conversa').getByRole('button', { name: `Abrir detalhes de ${name}` })).toHaveCount(1);
  }
});

test('passar o dedo rola o funil sem pegar o cartão', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'Só no toque.');
  await open(page, '/crm');
  const start = await centre(card(page, leadName('aurora', 6)).or(card(page, leadName('aurora', 2))).first());
  const touch = await finger(page);
  await touch.down(start);
  await touch.move({ x: start.x, y: start.y - 250 }, 10);
  await touch.up();
  await expect(page.getByTestId('crm-drag-ghost')).toHaveCount(0);
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(50);
});

test('mover pelo menu e pelo teclado; venda e reunião abrem a ficha e cancelar devolve', async ({ page, capture }) => {
  const name = leadName('aurora', 5);
  await open(page, '/crm');
  const options = page.getByRole('button', { name: `Opções de ${name}` });

  await options.click();
  await page.getByRole('menuitem', { name: 'Reunião (informar data)' }).click();
  const sheet = page.getByRole('dialog');
  await expect(sheet.getByLabel('Data e hora da reunião')).toBeVisible();
  await expect(sheet.getByLabel('Mover para etapa')).toHaveValue('MEETING');
  await capture('funil-mover-reuniao');
  await sheet.getByRole('button', { name: 'Fechar detalhes' }).click();
  await expect(column(page, 'Qualificado').getByRole('button', { name: `Abrir detalhes de ${name}` })).toHaveCount(1);

  await options.click();
  await page.getByRole('menuitem', { name: 'Ganho (registrar venda)' }).click();
  await expect(sheet.getByRole('button', { name: 'Fechar negócio', exact: true })).toBeVisible();
  await capture('funil-mover-venda');
  await sheet.getByRole('button', { name: 'Fechar detalhes' }).click();
  await expect(column(page, 'Qualificado').getByRole('button', { name: `Abrir detalhes de ${name}` })).toHaveCount(1);

  await options.scrollIntoViewIfNeeded();
  await options.focus();
  await page.waitForTimeout(300);
  await page.keyboard.press('Enter');
  await page.getByRole('menuitem', { name: 'Proposta enviada' }).press('Enter');
  await expect(column(page, 'Proposta enviada').getByRole('button', { name: `Abrir detalhes de ${name}` })).toHaveCount(1);
  await expect(options).toBeFocused();
  const undone = page.waitForResponse((response) => response.url().endsWith('/undo-move'));
  await toast(page).getByRole('button', { name: 'Desfazer' }).click();
  expect((await undone).status()).toBe(200);
  await expect(column(page, 'Qualificado').getByRole('button', { name: `Abrir detalhes de ${name}` })).toHaveCount(1);
});

test('a ficha de outra empresa não herda a venda pedida antes', async ({ page, isMobile }) => {
  const name = leadName('aurora', 5);
  const other = leadName('aurora', 3);
  await open(page, '/crm');
  const sheet = page.getByRole('dialog');
  await expect(async () => {
    await page.getByRole('button', { name: `Opções de ${name}` }).click({ timeout: 2_000 });
    await page.getByRole('menuitem', { name: 'Ganho (registrar venda)' }).click({ timeout: 2_000 });
    await expect(sheet.getByRole('button', { name: 'Fechar negócio', exact: true })).toBeVisible({ timeout: 3_000 });
  }).toPass();
  await sheet.getByRole('button', { name: 'Fechar detalhes' }).click();
  await expect(sheet).toBeHidden();

  // The search window asks the funnel for another company.
  await page.evaluate((company) => {
    const card = [...document.querySelectorAll('[aria-label]')].find((item) => item.getAttribute('aria-label') === `Abrir detalhes de ${company}`)!;
    const id = card.closest('[data-lead-id]')!.getAttribute('data-lead-id');
    window.dispatchEvent(new CustomEvent('atelier:open-company', { cancelable: true, detail: { id } }));
  }, other);
  await expect(sheet.getByRole('heading', { name: other })).toBeVisible();
  await expect(sheet.getByRole('navigation', { name: 'Seções da ficha' }).locator('[aria-pressed="true"]')).toHaveText('Resumo');
});

test('conflito com outra pessoa devolve o cartão e explica', async ({ page, capture, isMobile }) => {
  const index = isMobile ? 1 : 0;
  const name = leadName('aurora', index);
  await open(page, '/crm');
  await expect(card(page, name)).toBeVisible();
  // Someone else moves it behind this screen's back.
  const db = new PrismaClient({ datasources: { db: { url: usageDatabaseUrl() } } });
  try {
    await db.lead.updateMany({ where: { name }, data: { stage: 'QUALIFIED', stageEnteredAt: new Date(), version: { increment: 1 } } });
  } finally {
    await db.$disconnect();
  }
  await page.getByRole('button', { name: `Opções de ${name}` }).click();
  const refused = moved(page);
  await page.getByRole('menuitem', { name: 'Proposta enviada' }).click();
  expect((await refused).status()).toBe(409);
  await expect(page.getByRole('alert').filter({ hasText: 'Outra pessoa' })).toContainText('Qualificado');
  await expect(column(page, 'Qualificado').getByRole('button', { name: `Abrir detalhes de ${name}` })).toHaveCount(1);
  await capture('funil-conflito', { strict: true });
});

test.describe('vendedor', () => {
  test.use({ persona: 'aurora.vendedor' });

  test('move e descarta, mas não exclui de vez', async ({ page, capture }) => {
    await open(page, '/crm');
    await expect(card(page, leadName('aurora', 13))).toBeVisible();
    await expect(page.getByRole('button', { name: 'Esvaziar lixeira' })).toHaveCount(0);
    await capture('funil-vendedor', { strict: true });
  });
});

test.describe('muitas empresas', () => {
  test.use({ persona: 'arvello.dono' });

  test('duzentas empresas continuam fluidas', async ({ page }) => {
    const stages = ['CONTACTED', 'IN_CONVERSATION', 'QUALIFIED', 'PROPOSAL', 'FOLLOW_UP'] as const;
    const db = new PrismaClient({ datasources: { db: { url: usageDatabaseUrl() } } });
    try {
      await db.lead.createMany({ data: Array.from({ length: 200 }, (_, index) => ({ organizationId: 'arvello', osmId: `muitas/${index}`, name: `Empresa de volume ${index}`, stage: stages[index % stages.length] })) });
      await open(page, '/crm');
      await expect(card(page, 'Empresa de volume 0')).toBeVisible();

      const started = Date.now();
      await page.getByRole('searchbox', { name: 'Buscar empresas no funil' }).fill('volume 19');
      await expect(card(page, 'Empresa de volume 199')).toBeVisible();
      const searchMs = Date.now() - started;
      await page.getByRole('searchbox', { name: 'Buscar empresas no funil' }).fill('');

      // Frame times while a card is carried across the board.
      const from = await centre(card(page, 'Empresa de volume 195'));
      await card(page, 'Empresa de volume 195').scrollIntoViewIfNeeded();
      const start = await centre(card(page, 'Empresa de volume 195'));
      await page.evaluate(() => {
        const frames: number[] = [];
        (window as unknown as { frames_: number[] }).frames_ = frames;
        let last = performance.now();
        const tick = (now: number) => { frames.push(now - last); last = now; requestAnimationFrame(tick); };
        requestAnimationFrame(tick);
      });
      await page.mouse.move(start.x, start.y);
      await page.mouse.down();
      for (let round = 0; round < 3; round += 1) {
        await page.mouse.move(Math.min(start.x + 200, 380), 300, { steps: 20 });
        await page.mouse.move(start.x, 500, { steps: 20 });
      }
      const frames = await page.evaluate(() => (window as unknown as { frames_: number[] }).frames_.slice(2).sort((a, b) => a - b));
      await page.keyboard.press('Escape');
      await page.mouse.up();
      const median = frames[Math.floor(frames.length / 2)];
      console.log(`200 empresas (${test.info().project.name}): busca ${searchMs} ms; quadro mediano ${median.toFixed(1)} ms, p95 ${frames[Math.floor(frames.length * 0.95)].toFixed(1)} ms; início ${from.y}`);
      expect(median).toBeLessThan(50);
      await shot(page, test.info().project.name, 'funil-muitas');
    } finally {
      await db.lead.deleteMany({ where: { osmId: { startsWith: 'muitas/' } } });
      await db.$disconnect();
    }
  });
});
