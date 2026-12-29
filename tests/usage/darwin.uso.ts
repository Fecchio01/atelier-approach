import { PrismaClient } from '@prisma/client';
import type { Page } from '@playwright/test';

import { baseURL, usageDatabaseUrl } from './support/env';
import { expect, open, test } from './support/fixtures';

const organizationId = 'cliente-aurora';
const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date());
const db = new PrismaClient({ datasources: { db: { url: usageDatabaseUrl() } } });
const themes = ['dark', 'light'] as const;
const useTheme = (page: Page, value: string) => page.context().addCookies([{ name: 'arvello_theme', value, url: baseURL }]);

type Day = { key?: string; city: string; wanted: number; found: number; checkpoint?: object; status?: 'COMPLETED' | 'RUNNING' | 'FAILED'; error?: string };

const contacts = [
  { whatsapp: 'https://wa.me/5519999990001', phone: '(19) 99999-0001', instagram: 'https://www.instagram.com/exemplo/' },
  { phone: '(19) 99999-0002' },
  { instagram: 'https://www.instagram.com/exemplo/', website: 'https://example.com' },
  { phone: '(19) 3333-4444' },
  { whatsapp: 'https://wa.me/5519999990005', website: 'https://example.com' }
];
const names = ['Barbearia Navalha de Ouro', 'Barbearia do Zé', 'Barbearia Corte Fino', 'Barbearia Central', 'Barbearia com um nome comercial muito comprido para testar a quebra de linha', 'Barbearia Estilo', 'Barbearia Dom Pedro', 'Barbearia Vintage', 'Barbearia Bom Corte', 'Barbearia Imperial'];

async function clear() {
  await db.researchCampaign.deleteMany({ where: { organizationId } });
  await db.prospectCandidate.deleteMany({ where: { organizationId } });
}

async function prepare(days: Day[]) {
  await clear();
  await db.agentAutomationSettings.update({ where: { id: organizationId }, data: { paused: false, prospectingEnabled: true } });
  for (const [order, day] of days.entries()) {
    const campaign = await db.researchCampaign.create({ data: {
      organizationId, ownerId: 'team', idempotencyKey: day.key ?? `autonomous:${today}${order ? `:${order + 1}` : ''}`, requestFingerprint: 'uso', name: 'uso',
      niche: 'barbearia', region: `${day.city}, SP`, city: day.city, criteria: { automatic: true }, checkpoint: day.checkpoint ?? {}, maxCandidates: day.wanted,
      maxAreas: 12, completedAreas: day.status === 'RUNNING' ? 4 : 12, status: day.status ?? 'COMPLETED', error: day.error ?? null, workflowRunId: `uso-${order}`,
      createdAt: new Date(Date.now() - order * 1000)
    } });
    for (let index = 0; index < day.found; index += 1) {
      await db.prospectCandidate.create({ data: {
        organizationId, source: 'Overture', externalId: order === 0 && index === 5 ? 'demo/0' : `overture/uso-${order}-${index}`, name: names[index], normalizedName: names[index].toLowerCase(),
        identityFingerprint: `uso-${order}-${index}`, category: 'barber', address: `Rua de Teste, ${100 + index}, Centro, ${day.city} - SP`,
        ...contacts[index % contacts.length], campaigns: { create: { campaignId: campaign.id } }
      } });
    }
  }
}

test.afterAll(async () => {
  await clear();
  await db.agentAutomationSettings.update({ where: { id: organizationId }, data: { paused: true, prospectingEnabled: false } });
  await db.$disconnect();
});

// Nothing is searched from a test: a new round only answers.
test.beforeEach(async ({ page }) => {
  await page.route('**/api/agents/campaigns/resume-today', (route) => route.fulfill({ json: { resumed: false, reason: 'resumed_recently' } }));
});

for (const theme of themes) {
  test(`Darwin: dia completo, discard com desfazer e conversa (${theme})`, async ({ page, capture }) => {
    await useTheme(page, theme);
    await prepare([{ city: 'Campinas', wanted: 10, found: 10 }]);
    await open(page, '/agentes');
    await expect(page.getByText('10 de 10 empresas hoje')).toBeVisible();
    await capture(`darwin-completo-${theme}`, { strict: true });

    await page.getByRole('button', { name: `Opções de ${names[0]}`, exact: true }).click();
    // A full page capture scrolls, which closes the menu: the screen alone.
    await expect(page.getByRole('menuitem', { name: 'Ver análise' })).toBeVisible();
    await page.screenshot({ path: `${process.env.USAGE_OUT ?? 'usage-report'}/${test.info().project.name}/darwin-menu-${theme}.png`, animations: 'disabled' });
    // A screenshot can resize the phone page, which closes the menu: open it again if so.
    if (!await page.getByRole('menu').isVisible()) await page.getByRole('button', { name: `Opções de ${names[0]}`, exact: true }).click();
    await page.getByRole('menuitem', { name: 'Descartar: nicho incorreto' }).click();
    await expect(page.getByText('9 de 10 empresas hoje')).toBeVisible();
    await capture(`darwin-desfazer-${theme}`);
    await page.getByRole('button', { name: 'Desfazer' }).click();
    await expect(page.getByText('10 de 10 empresas hoje')).toBeVisible();

    await page.getByRole('button', { name: `Opções de ${names[1]}`, exact: true }).click();
    await page.getByRole('menuitem', { name: 'Ver análise' }).click();
    await expect(page.getByRole('dialog', { name: names[1] })).toBeVisible();
    await capture(`darwin-analise-${theme}`, { strict: true });
    await page.keyboard.press('Escape');

    await page.getByRole('button', { name: /Abrir conversa com Darwin/ }).click();
    await expect(page.getByRole('log', { name: 'Conversa com Darwin' })).toBeVisible();
    await capture(`darwin-conversa-${theme}`, { strict: true });
    await page.getByRole('button', { name: 'O que merece atenção no funil?' }).click();
    await expect(page.getByRole('log').getByText(/Dados:/)).toBeVisible();
    await capture(`darwin-conversa-resposta-${theme}`, { strict: true });
  });

  test(`Darwin: faltas, cada motivo (${theme})`, async ({ page, capture }) => {
    await useTheme(page, theme);
    await prepare([{ city: 'Campinas', wanted: 10, found: 3, checkpoint: { shortfall: 'SOURCE_DOWN', apifyFailed: true } }]);
    await open(page, '/agentes');
    await expect(page.getByText('O Google Maps não respondeu.')).toBeVisible();
    await capture(`darwin-falta-fonte-${theme}`, { strict: true });
    await page.getByRole('button', { name: 'Tentar de novo' }).click();
    await expect(page.getByText('O Darwin tentou há pouco. Espere alguns minutos.')).toBeVisible();

    await prepare([
      { city: 'Campinas', wanted: 5, found: 2, checkpoint: { shortfall: 'PARTIAL', paidLimitReached: true } },
      { city: 'Sorocaba', wanted: 5, found: 1, checkpoint: { shortfall: 'EXHAUSTED' } },
      { city: 'Santos', wanted: 5, found: 1, checkpoint: { shortfall: 'PARTIAL' } },
      { city: 'Jundiaí', wanted: 5, found: 0, status: 'FAILED', error: 'A fonte de empresas não respondeu. O Darwin tentará de novo na próxima hora.' },
      { city: 'Limeira', wanted: 5, found: 1, status: 'RUNNING' }
    ]);
    await open(page, '/agentes');
    await expect(page.getByText('O limite de buscas pagas de hoje acabou.')).toBeVisible();
    await expect(page.getByText('Não há mais empresas novas de barbearia em Sorocaba.')).toBeVisible();
    await capture(`darwin-falta-motivos-${theme}`, { strict: true });
  });

  test(`Darwin: vazio e pausado (${theme})`, async ({ page, capture }) => {
    await useTheme(page, theme);
    await prepare([]);
    await open(page, '/agentes');
    await expect(page.getByText('0 de 10 empresas hoje')).toBeVisible();
    await capture(`darwin-vazio-${theme}`, { strict: true });
    await db.agentAutomationSettings.update({ where: { id: organizationId }, data: { paused: true } });
    await open(page, '/agentes');
    await capture(`darwin-pausado-${theme}`, { strict: true });
  });
}

test.describe('vendedor', () => {
  test.use({ persona: 'aurora.vendedor' });
  test('vê a lista, sem os controles da rotina', async ({ page, capture }) => {
    await prepare([{ city: 'Campinas', wanted: 10, found: 2, checkpoint: { shortfall: 'EXHAUSTED' } }]);
    await open(page, '/agentes');
    await expect(page.getByRole('button', { name: /Pausar automações|Retomar automações/ })).toHaveCount(0);
    await expect(page.getByRole('link', { name: 'Mudar nichos' })).toHaveCount(0);
    await capture('darwin-vendedor', { strict: true });
  });
});
