import { chromium, type BrowserContext, type Page } from '@playwright/test';
import { PrismaClient } from '@prisma/client';

import { baseURL, usageDatabaseUrl } from './support/env';
import { expect, open, test } from './support/fixtures';
import { account } from './support/personas';

const aurora = account('aurora.dono');
const horizonte = account('horizonte.dono');
const endpoint = 'https://fcm.googleapis.com/fcm/send/aparelho-de-uso';

const database = () => new PrismaClient({ datasources: { db: { url: usageDatabaseUrl() } } });
let db: ReturnType<typeof database>;
test.beforeAll(() => { db = database(); });
test.afterAll(async () => {
  await db.pushSubscription.deleteMany();
  await db.notificationPreference.deleteMany();
  await db.$disconnect();
});
test.beforeEach(async () => {
  test.slow();
  await db.attemptLimit.deleteMany();
  await db.pushSubscription.deleteMany();
  await db.notificationPreference.deleteMany();
});

const useTheme = (context: BrowserContext, theme: 'dark' | 'light') => context.addCookies([{ name: 'arvello_theme', value: theme, url: baseURL }]);
const asked = (page: Page) => page.evaluate(() => (window as unknown as { asked: number }).asked);

/*
 * The headless browser has no push service: the permission and the address are stood in for, and
 * everything else (the screen, the requests, the database) is real.
 */
async function browserThat(page: Page, permission: 'default' | 'granted' | 'denied') {
  await page.addInitScript(([initial, address]) => {
    const state = window as unknown as { asked: number };
    state.asked = 0;
    let current = window.sessionStorage.getItem('uso:permissao') ?? initial;
    Object.defineProperty(window.Notification, 'permission', { get: () => current, configurable: true });
    window.Notification.requestPermission = async () => {
      state.asked += 1;
      current = 'granted';
      window.sessionStorage.setItem('uso:permissao', current);
      return 'granted';
    };
    const subscription = {
      options: { applicationServerKey: null },
      unsubscribe: async () => true,
      toJSON: () => ({ endpoint: address, keys: { p256dh: btoa(String.fromCharCode(...new Array(65).fill(4))).replace(/=+$/, ''), auth: btoa('0123456789abcdef').replace(/=+$/, '') } })
    };
    window.PushManager.prototype.subscribe = async () => { window.sessionStorage.setItem('uso:inscrito', '1'); return subscription as unknown as PushSubscription; };
    window.PushManager.prototype.getSubscription = async () => window.sessionStorage.getItem('uso:inscrito') ? subscription as unknown as PushSubscription : null;
  }, [permission, endpoint] as const);
}

const settings = async (page: Page) => {
  await open(page, '/configuracoes');
  const group = page.getByRole('region', { name: 'Avisos no celular' });
  await expect(group.getByRole('switch')).toHaveCount(3);
  return group;
};

test.describe('sem chaves', () => {
  test.skip(!process.env.USAGE_NO_PUSH, 'só na execução sem as chaves');
  test('a parte some da tela e do HTML e o servidor recusa', async ({ page }) => {
    await open(page, '/configuracoes');
    await expect(page.getByRole('radiogroup', { name: 'Tema' })).toBeVisible();
    await expect(page.getByText('Avisos no celular')).toHaveCount(0);
    expect(await page.content()).not.toMatch(/Avisos no celular|VAPID|publicKey/);
    expect((await page.request.get('/api/notifications')).status()).toBe(404);
  });
});

test.describe('com as chaves', () => {
  test.skip(Boolean(process.env.USAGE_NO_PUSH), 'precisa das chaves');

  for (const theme of ['dark', 'light'] as const) {
    test(`ligar e desligar no modo ${theme}`, async ({ page, context, capture }) => {
      await useTheme(context, theme);
      await browserThat(page, 'default');
      let group = await settings(page);
      // Everything off, and nothing asked by only opening the screen.
      for (const name of ['Retorno vencido', 'Resumo da manhã', 'Lista do Darwin pronta']) await expect(group.getByRole('switch', { name })).not.toBeChecked();
      await expect(group.getByText('Desligado neste aparelho.')).toBeVisible();
      expect(await asked(page)).toBe(0);
      await group.scrollIntoViewIfNeeded();
      await capture(`avisos-desligado-${theme}`, { strict: true });

      await group.getByRole('switch', { name: 'Retorno vencido' }).click();
      await expect(group.getByText('Ligado neste aparelho.')).toBeVisible();
      await expect(group.getByRole('switch', { name: 'Retorno vencido' })).toBeChecked();
      expect(await asked(page)).toBe(1);
      await expect.poll(() => db.pushSubscription.findMany({ select: { memberId: true, endpoint: true } })).toEqual([{ memberId: aurora.id, endpoint }]);
      await expect.poll(() => db.notificationPreference.findMany({ select: { followUp: true, morning: true, darwin: true } })).toEqual([{ followUp: true, morning: false, darwin: false }]);
      await capture(`avisos-ligado-${theme}`, { strict: true });

      group = await settings(page);
      await expect(group.getByText('Ligado neste aparelho.')).toBeVisible();
      await group.getByRole('button', { name: 'Desligar' }).click();
      await expect(group.getByText('Desligado neste aparelho.')).toBeVisible();
      await expect.poll(() => db.pushSubscription.count()).toBe(0);
      // The choices are the person's and stay.
      await expect(group.getByRole('switch', { name: 'Retorno vencido' })).toBeChecked();
    });

    test(`bloqueado, não suportado e iPhone fora da tela de início no modo ${theme}`, async ({ page, context, capture }, info) => {
      await useTheme(context, theme);
      await browserThat(page, 'denied');
      let group = await settings(page);
      await expect(group.getByText('Bloqueado neste aparelho.')).toBeVisible();
      await expect(group.getByText(/escolha Permitir e recarregue/)).toBeVisible();
      await group.scrollIntoViewIfNeeded();
      await capture(`avisos-bloqueado-${theme}`, { strict: true });

      await page.addInitScript(() => { delete (window as { PushManager?: unknown }).PushManager; });
      group = await settings(page);
      await expect(group.getByText('Este navegador não recebe avisos.')).toBeVisible();
      await group.scrollIntoViewIfNeeded();
      await capture(`avisos-sem-suporte-${theme}`, { strict: true });

      if (info.project.name !== 'cel') return;
      await page.addInitScript(() => { Object.defineProperty(navigator, 'userAgent', { get: () => 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_0 like Mac OS X) Safari/604.1' }); });
      group = await settings(page);
      await expect(group.getByText('Escolha Adicionar à Tela de Início.')).toBeVisible();
      await expect(group.getByRole('button', { name: 'Ligar neste aparelho' })).toHaveCount(0);
      await group.scrollIntoViewIfNeeded();
      await capture(`avisos-iphone-${theme}`, { strict: true });
    });

    test(`o aviso de outra conta pede a troca, no modo ${theme}`, async ({ page, context, capture }) => {
      await useTheme(context, theme);
      // A second account on this device, added from the account menu.
      await open(page, '/');
      await page.getByRole('button', { name: /^Contas: / }).click();
      await page.getByRole('dialog').getByRole('button', { name: 'Adicionar conta' }).click();
      await page.getByLabel('E-mail').fill(horizonte.email);
      await page.getByLabel('Senha', { exact: true }).fill(horizonte.password);
      await page.getByRole('button', { name: 'Entrar', exact: true }).click();
      await expect.poll(() => page.locator('html').getAttribute('data-account')).toBe(horizonte.id);

      const lead = await db.lead.findFirstOrThrow({ where: { organizationId: 'cliente-aurora', stage: 'PROPOSAL' } });
      const address = `/avisos/abrir?conta=${aurora.id}&para=empresa&item=${lead.id}`;
      await open(page, address);
      await expect(page.getByRole('heading', { level: 1, name: 'Aurora Climatização' })).toBeVisible();
      // The address alone switched nothing.
      await expect(page.locator('html')).toHaveAttribute('data-account', horizonte.id);
      await capture(`avisos-outra-conta-${theme}`, { strict: true });

      await page.getByRole('button', { name: 'Trocar de conta e ver' }).click();
      await expect.poll(() => page.url()).toContain(`/crm?lead=${lead.id}`);
      await expect(page.locator('html')).toHaveAttribute('data-account', aurora.id);
      await expect(page.getByRole('dialog').getByText(lead.name!).first()).toBeVisible();

      // Already in that account: straight to the item.
      await page.goto(address);
      await expect.poll(() => new URL(page.url()).pathname).toBe('/crm');

      await open(page, '/avisos/abrir?conta=alguem-de-fora&para=darwin');
      await expect(page.getByRole('heading', { level: 1, name: 'Entre na conta do aviso' })).toBeVisible();
      await capture(`avisos-conta-fora-${theme}`, { strict: true });
    });
  }

  test('remover a conta do aparelho e sair interrompem os avisos dela', async ({ page }) => {
    await browserThat(page, 'granted');
    let group = await settings(page);
    await group.getByRole('button', { name: 'Ligar neste aparelho' }).click();
    await expect(group.getByText('Ligado neste aparelho.')).toBeVisible();
    await page.getByRole('button', { name: /^Contas: / }).click();
    await page.getByRole('dialog').getByRole('button', { name: 'Sair desta conta' }).click();
    await expect.poll(() => new URL(page.url()).pathname).toBe('/login');
    await expect.poll(() => db.pushSubscription.count()).toBe(0);
  });

  test.describe('visitante', () => {
    test.use({ persona: null });
    test('o service worker é servido sem entrar, sem cache, e um aviso sem sessão leva à entrada', async ({ page }) => {
      const worker = await page.request.get('/sw.js', { maxRedirects: 0 });
      expect(worker.status()).toBe(200);
      expect(worker.headers()['content-type']).toContain('javascript');
      expect(worker.headers()['cache-control']).toContain('no-cache');
      await open(page, `/avisos/abrir?conta=${aurora.id}&para=hoje`);
      await expect(page.getByRole('link', { name: 'Entrar' })).toHaveAttribute('href', '/login');
      await expect(page.getByText('Aurora')).toHaveCount(0);
    });
  });

  // The headless shell shows no notifications: this one needs a whole Chromium (CHROMIUM_FULL_PATH).
  test('o service worker recebe um push de verdade no navegador e mostra o aviso', async () => {
    test.skip(!process.env.CHROMIUM_FULL_PATH, 'precisa de um Chromium completo');
    const browser = await chromium.launch({ executablePath: process.env.CHROMIUM_FULL_PATH, args: ['--disable-webgl', '--disable-3d-apis'] });
    try {
      const context = await browser.newContext({ baseURL });
      await context.grantPermissions(['notifications'], { origin: baseURL });
      const page = await context.newPage();
      await page.goto('/login');
      const session = await context.newCDPSession(page);
      let registrationId = '';
      session.on('ServiceWorker.workerRegistrationUpdated', ({ registrations }) => { registrationId = registrations.at(-1)?.registrationId ?? registrationId; });
      await session.send('ServiceWorker.enable');
      await page.evaluate(async () => { await navigator.serviceWorker.register('/sw.js'); await navigator.serviceWorker.ready; });
      await expect.poll(() => registrationId).not.toBe('');
      await session.send('ServiceWorker.deliverPushMessage', { origin: baseURL, registrationId, data: JSON.stringify({ title: 'Retorno vencido', body: 'Aurora Climatização. Toque para ver.', url: '/avisos/abrir', tag: 't' }) });
      await expect.poll(() => page.evaluate(async () => (await (await navigator.serviceWorker.ready).getNotifications()).map((notice) => `${notice.title} | ${notice.body}`)))
        .toEqual(['Retorno vencido | Aurora Climatização. Toque para ver.']);
    } finally {
      await browser.close();
    }
  });
});
