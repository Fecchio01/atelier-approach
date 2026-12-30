import { PrismaClient } from '@prisma/client';
import type { Page } from '@playwright/test';

import { hashPassword } from '../../lib/password';
import { usageDatabaseUrl } from './support/env';
import { expect, open, test } from './support/fixtures';
import { password } from './support/personas';

const useTheme = (page: Page, theme: 'light' | 'dark') => page.context().addCookies([{ name: 'arvello_theme', value: theme, domain: '127.0.0.1', path: '/' }]);
const fits = (page: Page) => expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth), { timeout: 5_000 }).toBeLessThanOrEqual(1);
const day = 864e5;

/** A company of its own, so that acting on the queue changes nothing the other scenarios see. */
async function company(id: string, filled: boolean) {
  const db = new PrismaClient({ datasources: { db: { url: usageDatabaseUrl() } } });
  const email = `dono@${id}.test`;
  try {
    if (await db.memberProfile.findFirst({ where: { email } })) return email;
    await db.organization.create({ data: { id, inviteToken: `${id}-convite`, name: 'Vidraçaria Três Irmãos', onboardedAt: new Date() } });
    await db.agentAutomationSettings.create({ data: { id, paused: true, prospectingEnabled: false } });
    const me = `${id}-dono`;
    const mate = `${id}-vendedora`;
    const person = async (memberId: string, name: string, address: string, role: 'OWNER' | 'SELLER') =>
      db.memberProfile.create({ data: { id: memberId, organizationId: id, name, email: address, role, credential: { create: { email: address, passwordHash: await hashPassword(password) } } } });
    await person(me, 'Maria Lopes', email, 'OWNER');
    await person(mate, 'Beatriz Nascimento', `vendas@${id}.test`, 'SELLER');
    if (!filled) return email;

    const now = Date.now();
    const at = (days: number) => new Date(now + days * day);
    let index = 0;
    const lead = (name: string, data: Record<string, unknown> = {}) => db.lead.create({ data: {
      organizationId: id, osmId: `${id}/${index}`, name, stageEnteredAt: at(-12), phone: `(21) 9${8000 + index}-${1000 + index++}`, ...data
    } });
    const task = (leadId: string, title: string, days: number, assigneeId: string) =>
      db.crmTask.create({ data: { leadId, title, type: 'WHATSAPP', dueDate: at(days), assigneeId, createdById: me, updatedById: me } });

    // Today in Brasília, a little ahead of now, so the meeting is still to come, even late at night.
    const lastMinute = Math.ceil((now - 3 * 36e5) / day) * day + 3 * 36e5 - 60_000;
    await lead('Clínica Bem Estar', { stage: 'MEETING', meetingAt: new Date(Math.min(now + 20 * 60_000, lastMinute)) });
    const late = await lead('Restaurante e Cervejaria Recanto do Pescador da Praia Grande', { stage: 'PROPOSAL', stageEnteredAt: at(-4) });
    await task(late.id, 'Enviar as fotos do último box de vidro instalado', -3, me);
    const back = await lead('Padaria Estrela', { stage: 'FOLLOW_UP' });
    await db.followUp.create({ data: { leadId: back.id, ownerId: me, note: 'Falar com o Sr. Antônio', dueDate: at(-1), returnStage: 'CONTACTED' } });
    const theirs = await lead('Academia Movimento', { stage: 'IN_CONVERSATION', stageEnteredAt: at(-1) });
    await task(theirs.id, 'Ligar para confirmar as medidas', 0, mate);
    await lead('Ótica Central', { stage: 'PROPOSAL', stageEnteredAt: at(-4) });
    await lead('Pet Shop Patas', { stage: 'IN_CONVERSATION', phone: null });
    await lead('Imobiliária Vista Mar', { stage: 'WON', stageEnteredAt: at(-45), wonAt: at(-45), wonById: me });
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
  // Signing in opens a new document: while it streams in, React keeps a hidden copy of it.
  await expect(page.locator('body > div[hidden][id^="S:"]')).toHaveCount(0);
}

const row = (page: Page, name: string) => page.getByRole('article', { name });
const names = (page: Page) => page.getByRole('article').evaluateAll((all) => all.map((element) => element.getAttribute('aria-label')!));
const toast = (page: Page, text: RegExp) => expect(page.getByRole('status').filter({ hasText: text })).toBeVisible();

test.use({ persona: null });

for (const theme of ['dark', 'light'] as const) {
  test(`abre na fila, filtra e cabe na tela (${theme})`, async ({ page, capture }, info) => {
    const email = await company(`hoje-${theme}-${info.project.name}`, true);
    await useTheme(page, theme);
    await enter(page, email);
    await expect(page).toHaveURL(/\/$/);
    await open(page, '/');
    await expect(page.getByRole('heading', { level: 1, name: 'Hoje' })).toBeVisible();
    expect(await names(page)).toEqual([
      'Clínica Bem Estar', 'Restaurante e Cervejaria Recanto do Pescador da Praia Grande', 'Padaria Estrela',
      'Academia Movimento', 'Ótica Central', 'Pet Shop Patas', 'Imobiliária Vista Mar'
    ]);
    await expect(row(page, 'Academia Movimento')).toContainText('De Beatriz Nascimento');
    await expect(row(page, 'Ótica Central')).toContainText('Da equipe, sem responsável');
    await expect(row(page, 'Padaria Estrela').getByRole('link', { name: 'WhatsApp' })).toHaveAttribute('data-contact', /leadId/);
    await capture(`hoje-cheio-${theme}`, { strict: true });
    await fits(page);

    await row(page, 'Padaria Estrela').getByRole('button', { name: 'Adiar Padaria Estrela' }).click();
    await expect(page.getByRole('menu')).toBeVisible();
    // Still there a moment later: nothing closes it by itself.
    await page.waitForTimeout(1_500);
    await expect(page.getByRole('menu')).toBeVisible();
    await capture(`hoje-adiar-${theme}`);
    // The full-page capture resizes the window, which closes any menu.
    await page.keyboard.press('Escape');
    await row(page, 'Padaria Estrela').getByRole('button', { name: 'Adiar Padaria Estrela' }).click();
    await page.getByRole('menuitem', { name: 'Escolher data…' }).click();
    await expect(page.getByRole('dialog', { name: 'Adiar para quando?' })).toBeVisible();
    await capture(`hoje-data-${theme}`, { strict: true });
    await page.getByRole('button', { name: 'Cancelar' }).click();

    await page.getByRole('radio', { name: /Minhas/ }).click();
    await expect(row(page, 'Ótica Central')).toHaveCount(0);
    await capture(`hoje-minhas-${theme}`, { strict: true });
    await page.reload();
    await expect(page.getByRole('radio', { name: /Minhas/ })).toBeChecked();
    await expect(row(page, 'Ótica Central')).toHaveCount(0);
  });

  test(`sem nada a fazer, sugere o próximo passo (${theme})`, async ({ page, capture }, info) => {
    const email = await company(`hoje-vazio-${theme}-${info.project.name}`, false);
    await useTheme(page, theme);
    await enter(page, email);
    await expect(page.getByText('Comece pela primeira empresa')).toBeVisible();
    await capture(`hoje-vazio-${theme}`, { strict: true });
    await fits(page);
  });
}

test('conclui e adia sem abrir a ficha, com Desfazer quando dá', async ({ page, capture }, info) => {
  const email = await company(`hoje-acoes-${info.project.name}`, true);
  await enter(page, email);
  await open(page, '/');

  // A task: postponed, gone; undone, back.
  const restaurant = 'Restaurante e Cervejaria Recanto do Pescador da Praia Grande';
  await row(page, restaurant).getByRole('button', { name: `Adiar ${restaurant}` }).click();
  await page.getByRole('menuitem', { name: 'Amanhã' }).click();
  await toast(page, /Adiado:/);
  await expect(row(page, restaurant)).toHaveCount(0);
  await capture('hoje-adiado');
  await page.getByRole('button', { name: 'Desfazer' }).click();
  await expect(row(page, restaurant)).toContainText('Tarefa atrasada há 3 dias');

  // A return: one's own can be undone too.
  await row(page, 'Padaria Estrela').getByRole('button', { name: 'Adiar Padaria Estrela' }).click();
  await page.getByRole('menuitem', { name: 'Próxima semana' }).click();
  await expect(row(page, 'Padaria Estrela')).toHaveCount(0);
  await page.getByRole('button', { name: 'Desfazer' }).click();
  await expect(row(page, 'Padaria Estrela')).toContainText('retorno atrasado há 1 dia');

  await row(page, 'Padaria Estrela').getByRole('button', { name: 'Concluir' }).click();
  await toast(page, /Retorno concluído/);
  await expect(row(page, 'Padaria Estrela')).toHaveCount(0);

  await row(page, restaurant).getByRole('button', { name: 'Concluir' }).click();
  await toast(page, /Tarefa concluída/);
  // What is left of the company is the proposal nobody answered.
  await expect(row(page, restaurant)).toContainText('Proposta sem resposta');

  // Nothing scheduled: postponing schedules the contact, and undoing cancels it.
  await row(page, 'Ótica Central').getByRole('button', { name: 'Adiar Ótica Central' }).click();
  await page.getByRole('menuitem', { name: 'Em 2 dias úteis' }).click();
  await toast(page, /Retorno marcado:/);
  await expect(row(page, 'Ótica Central')).toHaveCount(0);
  await page.getByRole('button', { name: 'Desfazer' }).click();
  await expect(row(page, 'Ótica Central')).toBeVisible();

  await row(page, 'Clínica Bem Estar').getByRole('button', { name: 'Remarcar Clínica Bem Estar' }).click();
  await page.getByRole('menuitem', { name: 'Amanhã' }).click();
  await toast(page, /Reunião remarcada:/);
  await expect(row(page, 'Clínica Bem Estar')).toHaveCount(0);

  // The name opens the company.
  await row(page, 'Ótica Central').getByRole('link', { name: /Ótica Central/ }).click();
  await expect(page).toHaveURL(/\/crm\?lead=/);
  await expect(page.getByRole('dialog')).toContainText('Ótica Central');
});

test('o Painel tem endereço próprio e os links antigos chegam nele', async ({ page, isMobile }, info) => {
  await enter(page, await company(`hoje-links-${info.project.name}`, false));
  await page.goto('/?period=month');
  await expect(page).toHaveURL(/\/painel\?period=month$/);
  await expect(page.getByRole('heading', { level: 1, name: 'Painel', exact: true })).toBeVisible();

  if (isMobile) {
    await page.getByRole('navigation', { name: 'Navegação principal mobile' }).getByRole('link', { name: 'Hoje' }).click();
  } else {
    await page.getByRole('navigation', { name: 'Navegação principal', exact: true }).getByRole('link', { name: 'Hoje' }).click();
  }
  await expect(page.getByRole('heading', { level: 1, name: 'Hoje' })).toBeVisible();
  await page.getByRole('button', { name: 'Buscar' }).filter({ visible: true }).click();
  await page.keyboard.type('painel');
  await page.keyboard.press('Enter');
  await expect(page).toHaveURL(/\/painel/);
});
