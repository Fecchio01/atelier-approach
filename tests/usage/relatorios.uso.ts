import { PrismaClient, type LeadStage } from '@prisma/client';
import type { Page } from '@playwright/test';

import { hashPassword } from '../../lib/password';
import { usageDatabaseUrl } from './support/env';
import { expect, open, test } from './support/fixtures';
import { password, type Persona } from './support/personas';

const useTheme = (page: Page, theme: 'light' | 'dark') => page.context().addCookies([{ name: 'arvello_theme', value: theme, domain: '127.0.0.1', path: '/' }]);
const fits = (page: Page) => expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), { timeout: 5_000 }).toBeLessThanOrEqual(1);
const canvas = { dark: 'rgb(0, 0, 0)', light: 'rgb(245, 245, 247)' };
const paint = (page: Page) => page.locator('body').evaluate((element) => getComputedStyle(element).backgroundColor);

type Size = 'cheia' | 'um' | 'vazia';

/**
 * A company of its own, so these screens do not change what the other scenarios see: `cheia` has
 * history, losses, proposals in the millions and long names; `um` has a single sale; `vazia` nothing.
 */
async function company(id: string, size: Size) {
  const db = new PrismaClient({ datasources: { db: { url: usageDatabaseUrl() } } });
  const email = `dono@${id}.test`;
  try {
    if (await db.memberProfile.findFirst({ where: { email } })) return email;
    await db.organization.create({ data: { id, inviteToken: `${id}-convite`, name: 'Construtora Albuquerque e Vasconcelos Empreendimentos', onboardedAt: new Date() } });
    const actorId = `${id}-dono`;
    await db.memberProfile.create({ data: { id: actorId, organizationId: id, name: 'Maria', email, role: 'OWNER', credential: { create: { email, passwordHash: await hashPassword(password) } } } });
    await db.agentAutomationSettings.create({ data: { id, paused: true, prospectingEnabled: false } });
    if (size === 'vazia') return email;

    const now = Date.now();
    const recent = new Date(now - 60_000);
    let count = 0;
    const lead = (name: string, stage: LeadStage, data: Record<string, unknown> = {}) => db.lead.create({ data: {
      organizationId: id, osmId: `${id}/${count += 1}`, name, stage, ...data
    } });
    const win = async (name: string, saleValue: number, mrr: number) => {
      const won = await lead(name, 'WON', {
        saleValue, mrr, wonAt: recent, wonById: actorId,
        activities: { create: { actorId, type: 'CONTACT', channel: 'PHONE', note: 'Conversa.', createdAt: new Date(now - 120_000) } },
        stageHistory: { create: { actorId, fromStage: 'PROPOSAL', toStage: 'WON', createdAt: recent } }
      });
      await db.saleEvent.create({ data: { leadId: won.id, actorId, saleValue, mrr, occurredAt: recent } });
    };
    if (size === 'um') {
      await win('Padaria Sol', 1500, 0);
      return email;
    }

    for (let index = 0; index < 5; index += 1) await win(`Incorporadora e Construtora Horizonte Atlântico Sul ${index + 1}`, 12_345_678.9, 1_234_567.8);
    const reasons = ['PRICE', 'PRICE', 'PRICE', 'TIMING', 'TIMING', 'NO_RESPONSE', 'OTHER', null, null] as const;
    for (const [index, reason] of reasons.entries()) {
      await lead(`Empresa perdida ${index + 1} com um nome bem comprido para quebrar a linha`, 'DISCARDED', {
        discardedAt: recent,
        activities: { create: { actorId, type: 'DISCARDED', note: 'Lead descartado.', discardReason: reason, discardNote: reason === 'OTHER' ? 'Fechou as portas depois de uma reforma que durou mais do que o previsto.' : null, createdAt: recent } },
        stageHistory: { create: { actorId, fromStage: 'PROPOSAL', toStage: 'DISCARDED', createdAt: recent } }
      });
    }
    // Proposals open in two stages: one with history enough, one without.
    for (const [index, stage] of (['PROPOSAL', 'PROPOSAL', 'MEETING'] as const).entries()) {
      const open = await lead(`Proposta aberta ${index + 1}`, stage);
      await db.proposal.create({ data: { leadId: open.id, createdById: actorId, versions: { create: { version: 1, leadVersion: 1, customerName: open.name!, contentHash: 'x', createdById: actorId, saleValue: 9_876_543.21, mrr: 876_543.21 } } } });
    }
    const targets = { approachesTarget: 2, salesTarget: 3, revenueTarget: 40_000_000 };
    const day = 864e5;
    await db.goal.create({ data: { organizationId: id, ownerId: '__team__', periodKind: 'MONTHLY', periodStart: new Date(now - 40 * day), periodEnd: new Date(now - 3 * day), ...targets } });
    await db.goal.create({ data: { organizationId: id, ownerId: '__team__', periodKind: 'MONTHLY', periodStart: new Date(now - 3 * day), periodEnd: new Date(now + 27 * day), ...targets } });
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

const openAll = (page: Page) => page.locator('[data-testid$="page-canvas"] details').evaluateAll((all) => all.forEach((item) => { (item as HTMLDetailsElement).open = true; }));

for (const theme of ['dark', 'light'] as const) {
  for (const role of ['dono', 'vendedor'] as const) {
    test.describe(`${role}, ${theme}`, () => {
      test.use({ persona: `aurora.${role}` as Persona });

      test(`relatórios e financeiro (${role}, ${theme})`, async ({ page, capture }) => {
        const manages = role === 'dono';
        await useTheme(page, theme);
        await open(page, '/relatorios');
        expect(await paint(page)).toBe(canvas[theme]);
        await expect(page.getByLabel('Importar resultados de PDF')).toHaveCount(manages ? 1 : 0);
        await capture(`relatorios-${role}-${theme}`, { strict: true });
        await fits(page);
        await page.getByRole('button', { name: 'Mais ações dos relatórios' }).click();
        await expect(page.getByRole('menuitem', { name: 'Importar resultados (PDF)' })).toHaveCount(manages ? 1 : 0);
        await expect(page.getByRole('menuitem', { name: 'Ir para o Painel' })).toBeVisible();
        await capture(`relatorios-${role}-menu-${theme}`);
        await page.keyboard.press('Escape');
        await openAll(page);
        await capture(`relatorios-${role}-aberto-${theme}`, { strict: true });
        await fits(page);

        await open(page, '/financeiro');
        expect(await paint(page)).toBe(canvas[theme]);
        await expect(page.getByRole('button', { name: 'Salvar' })).toHaveCount(manages ? 1 : 0);
        await expect(page.getByRole('heading', { name: 'Previsão de receita' })).toBeVisible();
        await capture(`financeiro-${role}-${theme}`, { strict: true });
        await fits(page);
      });
    });
  }

  test.describe(`empresa própria, ${theme}`, () => {
    test.use({ persona: null });

    test(`perdas, previsão e valores grandes (${theme})`, async ({ page, capture }, info) => {
      const email = await company(`relatorios-${info.project.name}`, 'cheia');
      await useTheme(page, theme);
      await enter(page, email);
      await open(page, '/relatorios?period=month');
      const losses = page.getByRole('region', { name: 'Motivos de perda' });
      await expect(losses).toContainText('9 empresas descartadas');
      await expect(losses).toContainText('Sem motivo informado');
      await losses.getByText('Ver anotações de “Outro”').click();
      await expect(losses).toContainText('Fechou as portas');
      await expect(page.getByText(/Passa de 100%/)).toHaveCount(0);
      await capture(`relatorios-cheia-${theme}`, { strict: true });
      await fits(page);
      await openAll(page);
      await capture(`relatorios-cheia-aberto-${theme}`, { strict: true });
      await fits(page);
      // The saved cycle before this one is still reachable, and has no losses.
      await page.getByRole('link', { name: /^Anterior/ }).click();
      await expect(page.getByRole('region', { name: 'Motivos de perda' })).toContainText('Nenhuma perda neste período.');
      await expect(page.getByRole('link', { name: 'Voltar ao ciclo atual' })).toBeVisible();

      // The same cycle shows the same revenue on the three screens.
      const revenue = /R\$\s61\.728\.394,50/;
      await open(page, '/relatorios?period=month');
      await expect(page.getByText(revenue).first()).toBeVisible();
      await open(page, '/financeiro');
      await expect(page.getByText(revenue).first()).toBeVisible();
      const forecast = page.getByRole('region', { name: 'Previsão de receita' });
      await expect(forecast).toContainText('Estimativa · venda única');
      await expect(forecast).toContainText('Fora da estimativa');
      await capture(`financeiro-cheia-${theme}`, { strict: true });
      await fits(page);
      await forecast.getByText('Como é calculada').click();
      await capture(`financeiro-cheia-calculo-${theme}`, { strict: true });
      await fits(page);

      // Comma or dot, both are read as the same money.
      await page.getByLabel('Capital inicial (R$)').fill('1500.50');
      await page.getByLabel('Lucro mensal (R$)').fill('2.000,75');
      await page.getByRole('button', { name: 'Salvar' }).click();
      await expect(page.getByRole('status').filter({ hasText: /salv/i })).toBeVisible();
      await open(page, '/financeiro');
      await expect(page.getByLabel('Capital inicial (R$)')).toHaveValue('1.500,5');
      await expect(page.getByLabel('Lucro mensal (R$)')).toHaveValue('2.000,75');
    });

    for (const size of ['um', 'vazia'] as const) {
      test(`empresa ${size === 'um' ? 'com um dado só' : 'sem nada'} (${theme})`, async ({ page, capture }, info) => {
        const email = await company(`rel-${size}-${info.project.name}`, size);
        await useTheme(page, theme);
        await enter(page, email);
        await open(page, '/relatorios');
        await expect(page.getByRole('region', { name: 'Motivos de perda' })).toContainText('Nenhuma perda neste período.');
        await capture(`relatorios-${size}-${theme}`, { strict: true });
        await fits(page);
        await open(page, '/financeiro');
        await expect(page.getByRole('region', { name: 'Previsão de receita' })).toContainText('Nenhuma proposta aberta');
        await capture(`financeiro-${size}-${theme}`, { strict: true });
        await fits(page);
      });
    }
  });
}

test('relatório diário, do fechamento à reabertura', async ({ page, capture }) => {
  await open(page, '/relatorios');
  await page.getByRole('button', { name: 'Fechar o dia' }).click();
  await page.getByRole('link', { name: 'Abrir relatório de hoje' }).click();
  await expect(page.getByRole('heading', { level: 1, name: 'Relatório diário' })).toBeVisible();
  await expect(page.getByRole('heading', { name: 'Resumo do dia' })).toBeVisible();
  await capture('relatorios-dia', { strict: true });
  await fits(page);
  await useTheme(page, 'light');
  await page.reload();
  await capture('relatorios-dia-claro', { strict: true });
  await page.getByRole('button', { name: 'Reabrir dia' }).click();
  await expect(page.getByRole('dialog', { name: 'Reabrir o dia?' })).toBeVisible();
  await capture('relatorios-reabrir', { strict: true });
  await page.getByRole('button', { name: 'Confirmar reabertura' }).click();
  await expect(page.getByText('Este dia ainda não foi fechado')).toBeVisible();
});

test('importar resultados pelo menu do Painel e pela busca chega ao importador', async ({ page, isMobile }) => {
  await open(page, '/painel');
  await page.getByRole('button', { name: 'Mais ações do painel' }).click();
  await page.getByRole('menuitem', { name: 'Importar resultados (PDF)' }).click();
  await expect(page).toHaveURL(/\/relatorios#importar$/);
  await expect(page.getByRole('heading', { name: 'Importar resultados (PDF)' })).toBeInViewport();
  await page.getByRole('button', { name: 'Mais ações dos relatórios' }).click();
  await page.getByRole('menuitem', { name: 'Importar resultados (PDF)' }).click();
  await expect(page.getByRole('heading', { name: 'Importar resultados (PDF)' })).toBeInViewport();

  // And from the search, on another screen.
  await open(page, '/equipe');
  if (isMobile) await page.getByRole('navigation', { name: 'Navegação principal mobile' }).getByRole('button', { name: /^Buscar/ }).click();
  else await page.keyboard.press('ControlOrMeta+k');
  await page.keyboard.type('importar resultados');
  await page.getByRole('option', { name: /Importar resultados/ }).click();
  await expect(page.getByRole('heading', { name: 'Importar resultados (PDF)' })).toBeInViewport();
});

test.describe('ciclo passado', () => {
  test.use({ persona: null });

  test('um ciclo passado diz se é semanal ou mensal', async ({ page, capture }, info) => {
    const id = `rel-ciclo-${info.project.name}`;
    const email = await company(id, 'um');
    const db = new PrismaClient({ datasources: { db: { url: usageDatabaseUrl() } } });
    const day = 86_400_000;
    const midnight = new Date(`${new Date(Date.now() - 70 * day).toISOString().slice(0, 10)}T03:00:00.000Z`);
    try {
      for (const [periodKind, days] of [['WEEKLY', 7], ['MONTHLY', 30]] as const) {
        const periodStart = midnight;
        await db.goal.upsert({
          where: { organizationId_ownerId_periodKind_periodStart: { organizationId: id, ownerId: '__team__', periodKind, periodStart } },
          create: { organizationId: id, ownerId: '__team__', periodKind, periodStart, periodEnd: new Date(periodStart.getTime() + days * day) },
          update: {}
        });
      }
    } finally { await db.$disconnect(); }
    await page.goto('/login');
    await page.getByLabel('E-mail').fill(email);
    await page.getByLabel('Senha', { exact: true }).fill(password);
    await page.getByRole('button', { name: 'Entrar' }).click();
    await page.waitForURL((url) => !url.pathname.startsWith('/login'));

    for (const [period, name] of [['week', 'Ciclo semanal'], ['month', 'Ciclo mensal']]) {
      await open(page, `/relatorios?period=${period}&start=${encodeURIComponent(midnight.toISOString())}`);
      await expect(page.getByText(new RegExp(`${name} · período analisado`, 'i'))).toBeVisible();
      await capture(`relatorios-${name.toLowerCase().replace(' ', '-')}`);
    }
  });
});
