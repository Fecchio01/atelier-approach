import { PrismaClient } from '@prisma/client';
import type { Page } from '@playwright/test';

import { hashPassword } from '../../lib/password';
import { usageDatabaseUrl } from './support/env';
import { expect, open, test } from './support/fixtures';
import { password } from './support/personas';

/** Light or black, as chosen in Configurações. */
const useTheme = (page: Page, theme: 'light' | 'dark') => page.context().addCookies([{ name: 'arvello_theme', value: theme, domain: '127.0.0.1', path: '/' }]);
const fits = (page: Page) => expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), { timeout: 5_000 }).toBeLessThanOrEqual(1);

for (const theme of ['dark', 'light'] as const) {
  for (const role of ['dono', 'vendedor'] as const) {
    test.describe(`${role}, ${theme}`, () => {
      test.use({ persona: `aurora.${role}` });

      test(`painel, relatórios e financeiro (${role}, ${theme})`, async ({ page, capture }) => {
        await useTheme(page, theme);
        await open(page, '/painel');
        await capture(`painel-${role}-${theme}`, { strict: true });
        await fits(page);
        await page.getByRole('button', { name: 'Mais ações do painel' }).click();
        await expect(page.getByRole('menuitem', { name: 'Fechar o dia' })).toBeVisible();
        await expect(page.getByRole('menuitem', { name: 'Importar resultados (PDF)' })).toHaveCount(role === 'dono' ? 1 : 0);
        await capture(`painel-${role}-menu-${theme}`);
        await page.keyboard.press('Escape');
        if (theme === 'light') return;
        await open(page, '/relatorios');
        await capture(`relatorios-${role}`);
        await open(page, '/financeiro');
        await capture(`financeiro-${role}`);
      });
    });
  }
}

test('fechar e reabrir o dia pelo menu', async ({ page, capture }) => {
  await open(page, '/painel');
  const menu = page.getByRole('button', { name: 'Mais ações do painel' });
  await menu.click();
  await page.getByRole('menuitem', { name: 'Fechar o dia' }).click();
  const status = page.getByRole('status', { name: 'Fechamento do dia' });
  await expect(status).toContainText('Dia fechado');
  await expect(status.getByRole('link', { name: 'Abrir relatório de hoje' })).toBeVisible();
  await capture('painel-dia-fechado');
  await menu.click();
  await page.getByRole('menuitem', { name: 'Reabrir dia' }).click();
  await page.getByRole('button', { name: 'Confirmar reabertura' }).click();
  await expect(status).not.toContainText('Dia fechado');
});

/** A company of its own, so these screens do not change what the other scenarios see. */
async function company(id: string, name: string, withMillions: boolean) {
  const db = new PrismaClient({ datasources: { db: { url: usageDatabaseUrl() } } });
  const email = `dono@${id}.test`;
  try {
    if (await db.memberProfile.findFirst({ where: { email } })) return email;
    await db.organization.create({ data: { id, inviteToken: `${id}-convite`, name, onboardedAt: new Date() } });
    const member = `${id}-dono`;
    await db.memberProfile.create({ data: { id: member, organizationId: id, name: 'Maria', email, role: 'OWNER', credential: { create: { email, passwordHash: await hashPassword(password) } } } });
    await db.agentAutomationSettings.create({ data: { id, paused: true, prospectingEnabled: false } });
    if (!withMillions) return email;

    const now = Date.now();
    for (let index = 0; index < 4; index += 1) {
      const lead = await db.lead.create({ data: {
        organizationId: id, osmId: `${id}/${index}`, name: `Incorporadora e Construtora Horizonte Atlântico ${index + 1}`, stage: 'WON',
        saleValue: 12_345_678, mrr: 1_234_567, wonAt: new Date(now - 3_600_000), wonById: member,
        activities: { create: { actorId: member, type: 'CONTACT', channel: 'PHONE', note: 'Conversa.', createdAt: new Date(now - 7_200_000) } },
        stageHistory: { create: { actorId: member, fromStage: 'CONTACTED', toStage: 'WON', createdAt: new Date(now - 3_600_000) } }
      } });
      await db.saleEvent.create({ data: { leadId: lead.id, actorId: member, saleValue: 12_345_678, mrr: 1_234_567, occurredAt: new Date(now - 3_600_000) } });
    }
    const targets = { approachesTarget: 2, interestsTarget: 10, meetingsTarget: 4, salesTarget: 3, revenueTarget: 40_000_000, mrrTarget: 9_000_000, conversionRateTarget: 10 };
    const day = 864e5;
    for (const periodKind of ['WEEKLY', 'MONTHLY'] as const) {
      await db.goal.create({ data: { organizationId: id, ownerId: '__team__', periodKind, periodStart: new Date(now - 3 * day), periodEnd: new Date(now + 4 * day), ...targets } });
    }
    return email;
  } finally {
    await db.$disconnect();
  }
}

async function enter(page: Page, email: string) {
  await page.goto('/login');
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await page.waitForURL((url) => !url.pathname.startsWith('/login'));
}

test.describe('empresa sem nada', () => {
  test.use({ persona: null });

  for (const theme of ['dark', 'light'] as const) {
    test(`orienta em vez de desenhar gráficos vazios (${theme})`, async ({ page, capture }, info) => {
      const email = await company(`vazia-${info.project.name}`, 'Vazia Recém Chegada', false);
      await useTheme(page, theme);
      await enter(page, email);
      await open(page, '/painel');
      await expect(page.getByText('Comece pela primeira empresa')).toBeVisible();
      await expect(page.getByRole('heading', { name: 'Ritmo de prospecção' })).toHaveCount(0);
      await expect(page.getByRole('heading', { name: 'Funil atual' })).toHaveCount(0);
      await capture(`painel-vazio-${theme}`, { strict: true });
      await open(page, '/metas');
      await capture(`metas-vazio-${theme}`, { strict: true });
    });
  }
});

test.describe('valores na casa dos milhões', () => {
  test.use({ persona: null });

  for (const theme of ['dark', 'light'] as const) {
    test(`aparecem inteiros (${theme})`, async ({ page, capture }, info) => {
      const email = await company(`milhoes-${info.project.name}`, 'Construtora Albuquerque e Vasconcelos Empreendimentos', true);
      await useTheme(page, theme);
      await enter(page, email);
      await open(page, '/painel');
      await expect(page.getByText(/R\$\s49\.382\.712/).first()).toBeVisible();
      await capture(`painel-milhoes-${theme}`, { strict: true });
      await fits(page);
      await open(page, '/metas');
      await capture(`metas-milhoes-${theme}`, { strict: true });
      await fits(page);
    });
  }
});

test('o painel cabe na largura da tela', async ({ page }) => {
  await open(page, '/painel');
  await fits(page);
});

test('o painel diz o que cada número conta', async ({ page }) => {
  await open(page, '/painel');
  await expect(page.getByText('Empresas abordadas pela primeira vez').first()).toBeVisible();
  await expect(page.getByText('Chegaram a Qualificado').first()).toBeVisible();
  await expect(page.getByText('Avanços para reunião').first()).toBeVisible();
});
