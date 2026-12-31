import { PrismaClient, type LeadStage, type Prisma } from '@prisma/client';
import type { Page } from '@playwright/test';
import { PDFDocument, StandardFonts } from 'pdf-lib';

import { hashPassword } from '../../lib/password';
import { usageDatabaseUrl } from './support/env';
import { expect, open, test } from './support/fixtures';
import { account, password } from './support/personas';

/*
 * Behaviour the retired tests/e2e suite held and no other scenario covered: the search that goes on
 * in batches and is still there on coming back, the actions of the record that change or erase
 * history, goals written by hand and read from a PDF, and the feedback while something is on its way.
 */

const db = new PrismaClient({ datasources: { db: { url: usageDatabaseUrl() } } });
test.afterAll(() => db.$disconnect());
test.use({ persona: null });

/** A company of its own for each scenario and device: these change and erase what they touch. */
async function ownCompany(id: string) {
  const email = `dono@${id}.test`;
  await db.organization.create({ data: { id, inviteToken: `${id}-convite`, name: `Empresa ${id}`, onboardedAt: new Date() } });
  await db.memberProfile.create({ data: { id: `${id}-dono`, organizationId: id, name: 'Maria', email, role: 'OWNER', credential: { create: { email, passwordHash: await hashPassword(password) } } } });
  await db.agentAutomationSettings.create({ data: { id, paused: true, prospectingEnabled: false } });
  const lead = (name: string, stage: LeadStage, data: Partial<Prisma.LeadUncheckedCreateInput> = {}) => db.lead.create({ data: { organizationId: id, osmId: `${id}/${name}`, name, stage, ...data } });
  return { id, email, actorId: `${id}-dono`, lead };
}

async function enter(page: Page, email: string) {
  await page.goto('/login');
  await page.getByLabel('E-mail').fill(email);
  await page.getByLabel('Senha', { exact: true }).fill(password);
  await page.getByRole('button', { name: 'Entrar' }).click();
  await page.waitForURL((url) => !url.pathname.startsWith('/login'));
}

/** Through the menu, as a person goes: the app is not loaded again. */
async function goTo(page: Page, isMobile: boolean, name: string) {
  if (isMobile) {
    const bar = page.getByRole('navigation', { name: 'Navegação principal mobile' }).getByRole('link', { name, exact: true });
    if (await bar.count()) return bar.click();
    await page.getByRole('button', { name: 'Mais opções' }).click();
    return page.getByRole('dialog', { name: 'Mais opções de navegação' }).getByRole('link', { name, exact: true }).click();
  }
  return page.getByRole('navigation', { name: 'Navegação principal', exact: true }).getByRole('link', { name, exact: true }).click();
}

async function openRecord(page: Page, name: string) {
  const record = page.getByRole('dialog', { name, exact: true });
  await expect(async () => {
    await page.getByRole('button', { name: `Abrir detalhes de ${name}`, exact: true }).click();
    await expect(record).toBeVisible({ timeout: 3_000 });
  }).toPass();
  return record;
}

const business = (key: string, name: string, extra: object = {}) => ({
  osmId: `overture/fluxos-${key}`, name, phone: null, website: null, instagram: null, whatsapp: null,
  address: 'Rua de Teste, 1, Campinas - SP', category: 'car_detailing', latitude: -22.9, longitude: -47.06, source: 'Overture', alreadyWorked: false, ...extra
});

async function search(page: Page) {
  await page.getByLabel('Nicho').fill('oficina');
  await page.getByRole('button', { name: 'Pesquisar', exact: true }).click();
}

const results = (page: Page) => page.locator('article').getByRole('heading', { level: 2 });
const card = (page: Page, name: string) => page.locator('article').filter({ hasText: name });

test('a pesquisa cresce em lotes, sem repetir, e continua lá quando a pessoa volta', async ({ page, isMobile }) => {
  const company = await ownCompany(`fluxos-lotes-${isMobile ? 'cel' : 'pc'}`);
  const asked: URLSearchParams[] = [];
  const first = Array.from({ length: 12 }, (_, index) => business(`${index}`, `Oficina ${String(index).padStart(2, '0')}`));
  await page.route('**/api/search?*', async (route) => {
    const params = new URL(route.request().url()).searchParams;
    asked.push(params);
    if (params.has('searchId')) {
      await new Promise((resolve) => setTimeout(resolve, 400));
      // The first company comes again, now with a phone, and one better than all of them.
      return route.fulfill({ json: { businesses: [{ ...first[0], phone: '(19) 99999-0001' }, business('nova', 'Oficina Completa', { phone: '(19) 99999-0002', instagram: 'oficina', whatsapp: 'https://wa.me/5519999990002' })], searchId: 'lote / 2?', hasMore: false } });
    }
    return route.fulfill({ json: { businesses: first, searchId: 'lote / 1?', hasMore: true } });
  });
  await enter(page, company.email);
  await open(page, '/pesquisa');
  await page.getByLabel('Região / estado').selectOption('São Paulo, SP');
  await page.getByLabel('Cidade (opcional)').fill('Campinas');
  await search(page);
  await expect(page.getByText('12 empresas novas, em ordem de prioridade.')).toBeVisible();
  expect(Object.fromEntries(asked[0])).toMatchObject({ niche: 'oficina', region: 'São Paulo, SP', city: 'Campinas', country: 'BR', includeWorked: 'false' });

  await page.getByRole('button', { name: 'Carregar mais empresas' }).click();
  await expect(page.getByRole('button', { name: 'Buscando mais empresas…' })).toBeVisible();
  await expect(page.getByText('13 empresas novas, em ordem de prioridade.')).toBeVisible();
  expect(asked[1].get('searchId')).toBe('lote / 1?');
  await expect(results(page).first()).toHaveText('Oficina Completa');
  await expect(results(page).filter({ hasText: 'Oficina 00' })).toHaveCount(1);
  await expect(page.getByRole('button', { name: 'Carregar mais empresas' })).toHaveCount(0);

  await page.evaluate(() => window.scrollTo(0, 600));
  const scrolled = await page.evaluate(() => window.scrollY);
  expect(scrolled).toBeGreaterThan(300);
  await goTo(page, isMobile, 'Funil');
  await expect(page).toHaveURL(/\/crm$/);
  await goTo(page, isMobile, 'Pesquisa');
  await expect(page.getByText('13 empresas novas, em ordem de prioridade.')).toBeVisible();
  await expect(page.getByLabel('Região / estado')).toHaveValue('São Paulo, SP');
  await expect(page.getByLabel('Cidade (opcional)')).toHaveValue('Campinas');
  await expect.poll(() => page.evaluate(() => window.scrollY)).toBeGreaterThan(300);
  expect(asked).toHaveLength(2);
});

test('uma continuação atrasada não entra na busca nova, e a vencida pede outra busca', async ({ page, isMobile }) => {
  const company = await ownCompany(`fluxos-atraso-${isMobile ? 'cel' : 'pc'}`);
  let release = () => {};
  const held = new Promise<void>((resolve) => { release = resolve; });
  let searches = 0;
  await page.route('**/api/search?*', async (route) => {
    const searchId = new URL(route.request().url()).searchParams.get('searchId');
    if (searchId === 'antiga') {
      await held;
      return route.fulfill({ json: { businesses: [business('atrasada', 'Empresa Atrasada')], searchId, hasMore: false } });
    }
    if (searchId) return route.fulfill({ status: 410, json: { error: 'Sessão expirada.' } });
    searches += 1;
    return route.fulfill({ json: searches === 1
      ? { businesses: [business('velha', 'Empresa da Busca Antiga')], searchId: 'antiga', hasMore: true }
      : { businesses: [business('nova', 'Empresa da Busca Nova')], searchId: 'nova', hasMore: true } });
  });
  await enter(page, company.email);
  await open(page, '/pesquisa');
  await search(page);
  const continued = page.waitForRequest((request) => request.url().includes('searchId=antiga'));
  await page.getByRole('button', { name: 'Carregar mais empresas' }).click();
  await continued;
  await page.getByRole('button', { name: 'Pesquisar', exact: true }).click();
  await expect(results(page)).toHaveText(['Empresa da Busca Nova']);
  const late = page.waitForResponse((response) => response.url().includes('searchId=antiga'));
  release();
  await late;
  await page.waitForTimeout(300);
  await expect(results(page)).toHaveText(['Empresa da Busca Nova']);

  await page.getByRole('button', { name: 'Carregar mais empresas' }).click();
  await expect(page.getByText('Esta pesquisa expirou. Faça uma nova pesquisa para continuar.')).toBeVisible();
  await expect(page.getByRole('button', { name: 'Carregar mais empresas' })).toHaveCount(0);
});

test('no resultado: cancelar não grava, repetida leva ao registro, descartar só some se der certo', async ({ page, isMobile }) => {
  const company = await ownCompany(`fluxos-cartao-${isMobile ? 'cel' : 'pc'}`);
  const known = await company.lead('Oficina Conhecida', 'CONTACTED');
  const found = [business('nada', 'Oficina Sem Contato', { address: null, latitude: null, longitude: null }), business('repetida', 'Oficina Repetida'), business('descarte', 'Oficina Descartada')];
  await page.route('**/api/search?*', (route) => route.fulfill({ json: { businesses: found, searchId: 'cartao', hasMore: false } }));
  let saves = 0;
  await page.route('**/api/leads', (route) => {
    if (route.request().method() !== 'POST') return route.continue();
    saves += 1;
    return route.fulfill({ status: 409, json: { error: 'Esta empresa já está no funil.', href: `/crm?lead=${known.id}` } });
  });
  let fails = true;
  await page.route('**/api/research/dismissals', (route) => fails ? route.fulfill({ status: 503, json: { error: 'Não deu para descartar agora.' } }) : route.continue());

  await enter(page, company.email);
  await open(page, '/pesquisa');
  await search(page);

  const bare = card(page, 'Oficina Sem Contato');
  await bare.getByText('Ver dados e prioridade').click();
  // Phone, site, Instagram and WhatsApp.
  await expect(bare.getByText('Não informado', { exact: true })).toHaveCount(4);
  await bare.getByRole('button', { name: 'Marcar como abordada' }).click();
  await bare.getByRole('button', { name: 'Cancelar abordagem' }).click();
  await expect(bare.getByRole('button', { name: 'Marcar como abordada' })).toBeVisible();
  expect(saves).toBe(0);

  const gone = card(page, 'Oficina Descartada');
  await gone.getByRole('button', { name: 'Descartar empresa' }).click();
  await expect(gone.getByRole('alert')).toHaveText('Não deu para descartar agora.');
  fails = false;
  await gone.getByRole('button', { name: 'Descartar empresa' }).click();
  await expect(gone).toHaveCount(0);

  const repeated = card(page, 'Oficina Repetida');
  await repeated.getByRole('button', { name: 'Marcar como abordada' }).click();
  await repeated.getByRole('button', { name: 'Salvar abordagem' }).click();
  await expect(repeated.getByText('Esta empresa já está no funil.')).toBeVisible();
  await repeated.getByRole('button', { name: 'Abrir no funil' }).click();
  await expect(page).toHaveURL(new RegExp(`/crm\\?lead=${known.id}&notice=duplicate`));
  await expect(page.getByText('Esta empresa já está no funil.').first()).toBeVisible();
  await expect(page.getByRole('dialog', { name: 'Oficina Conhecida', exact: true })).toBeVisible();
});

test('devolver para a pesquisa: cancelar, falhar e confirmar', async ({ page, isMobile }) => {
  const company = await ownCompany(`fluxos-devolver-${isMobile ? 'cel' : 'pc'}`);
  const lead = await company.lead('Padaria Devolvida', 'CONTACTED');
  let fails = true;
  await page.route(`**/api/leads/${lead.id}`, (route) => fails && route.request().method() === 'DELETE'
    ? route.fulfill({ status: 503, json: { error: 'Falha temporária ao devolver.' } }) : route.continue());
  await enter(page, company.email);
  await open(page, '/crm');
  const record = await openRecord(page, 'Padaria Devolvida');
  const ask = async () => {
    await record.getByRole('button', { name: 'Mais opções' }).click();
    await record.getByRole('menuitem', { name: 'Devolver para pesquisa' }).click();
  };
  const confirmation = record.getByRole('alertdialog', { name: 'Devolver empresa para pesquisa?' });
  await ask();
  await confirmation.getByRole('button', { name: 'Cancelar' }).click();
  await expect(confirmation).toHaveCount(0);
  expect(await db.lead.count({ where: { id: lead.id } })).toBe(1);

  await ask();
  await confirmation.getByRole('button', { name: 'Confirmar devolução' }).click();
  await expect(confirmation.getByRole('alert')).toHaveText('Falha temporária ao devolver.');
  fails = false;
  await confirmation.getByRole('button', { name: 'Confirmar devolução' }).click();
  await expect(record).toHaveCount(0);
  await expect(page.getByRole('button', { name: 'Abrir detalhes de Padaria Devolvida', exact: true })).toHaveCount(0);
  await expect(page).toHaveURL(/\/crm$/);
  expect(await db.lead.count({ where: { id: lead.id } })).toBe(0);
});

test('ficha: falha mantém a etapa; venda é corrigida e reaberta; retorno é reagendado e concluído', async ({ page, isMobile }) => {
  const company = await ownCompany(`fluxos-ficha-${isMobile ? 'cel' : 'pc'}`);
  const won = await company.lead('Clínica Vendida', 'WON', { saleValue: 1000, mrr: 200, wonAt: new Date(), wonById: company.actorId });
  await db.saleEvent.create({ data: { leadId: won.id, actorId: company.actorId, saleValue: 1000, mrr: 200 } });
  const back = await company.lead('Ótica Retorno', 'FOLLOW_UP');
  await db.followUp.create({ data: { leadId: back.id, ownerId: company.actorId, note: 'Retomar', dueDate: new Date(Date.now() + 864e5), returnStage: 'CONTACTED' } });
  await company.lead('Studio Parado', 'CONTACTED');
  await enter(page, company.email);
  await open(page, '/crm');

  // A change the server refuses leaves the company where it was, and says why.
  let record = await openRecord(page, 'Studio Parado');
  await page.route('**/api/leads/*', (route) => route.request().method() === 'PATCH'
    ? route.fulfill({ status: 500, json: { error: 'Falha de teste.' } }) : route.continue());
  await record.getByLabel('Mover para etapa').selectOption('QUALIFIED');
  await expect(record.getByRole('alert')).toContainText('Falha de teste.');
  await expect(record.getByLabel('Mover para etapa')).toHaveValue('CONTACTED');
  await page.unroute('**/api/leads/*');
  await record.getByRole('button', { name: 'Fechar detalhes' }).click();

  record = await openRecord(page, 'Ótica Retorno');
  await record.getByLabel('Data do retorno').fill('2027-03-10T15:30');
  await record.getByRole('button', { name: 'Reagendar retorno' }).click();
  // The old date is closed and a new one takes its place.
  const pendingReturn = () => db.followUp.findFirst({ where: { leadId: back.id, state: 'PENDING' } });
  await expect.poll(async () => (await pendingReturn())?.dueDate.toISOString()).toBe('2027-03-10T18:30:00.000Z');
  await expect(record.getByText('10/03/2027, 15:30')).toBeVisible();
  await record.getByRole('button', { name: 'Concluir retorno' }).click();
  await expect.poll(pendingReturn).toBeNull();
  await record.getByRole('button', { name: 'Fechar detalhes' }).click();

  // The sold company lives with the clients; its record still corrects and reopens the sale.
  await open(page, `/crm?lead=${won.id}`);
  record = page.getByRole('dialog', { name: 'Clínica Vendida', exact: true });
  await record.getByRole('button', { name: 'Venda', exact: true }).click();
  await record.getByLabel('Valor da venda').fill('1.250,50');
  await record.getByRole('button', { name: 'Salvar valores da venda' }).click();
  await expect(record.getByText('Valores da venda salvos.')).toBeVisible();
  await expect.poll(async () => Number((await db.saleEvent.findFirstOrThrow({ where: { leadId: won.id } })).saleValue)).toBe(1250.5);
  await record.getByLabel('Mover para etapa').selectOption('CONTACTED');
  await record.getByRole('button', { name: 'Reabrir negócio' }).click();
  await expect(record.getByLabel('Mover para etapa')).toHaveValue('CONTACTED');
  await record.getByRole('button', { name: 'Histórico', exact: true }).click();
  await expect(record.getByRole('list', { name: 'Histórico de atividades' })).toContainText('Venda revertida');
});

test('esvaziar a lixeira apaga de vez, depois de confirmar', async ({ page, isMobile }) => {
  const company = await ownCompany(`fluxos-lixeira-${isMobile ? 'cel' : 'pc'}`);
  await company.lead('Empresa no Lixo', 'DISCARDED', { discardedAt: new Date() });
  await enter(page, company.email);
  await open(page, '/crm');
  await page.getByRole('button', { name: 'Esvaziar lixeira' }).click();
  const confirmation = page.getByRole('alertdialog', { name: 'Esvaziar lixeira?' });
  await confirmation.getByRole('button', { name: /^(Esvaziar|Excluir|Apagar|Confirmar)/ }).click();
  await expect(page.getByText('1 empresa removida permanentemente.')).toBeVisible();
  expect(await db.lead.count({ where: { organizationId: company.id } })).toBe(0);
});

/** A goals report, as the importer reads it. */
async function goalsPdf() {
  const pdf = await PDFDocument.create();
  const font = await pdf.embedFont(StandardFonts.Helvetica);
  const sheet = pdf.addPage();
  ['Abordagens: meta 25', 'Carros: atual 1, meta 3 carros'].forEach((line, index) => sheet.drawText(line, { x: 36, y: 760 - index * 22, size: 12, font }));
  return Buffer.from(await pdf.save());
}

test('metas: cada ciclo guarda o seu rascunho, o indicador criado fica e o PDF é aplicado', async ({ page, isMobile }) => {
  const company = await ownCompany(`fluxos-metas-${isMobile ? 'cel' : 'pc'}`);
  await enter(page, company.email);
  await open(page, '/metas');
  // Typed before the page answers, a value is lost.
  await page.waitForLoadState('networkidle');
  const weekly = page.getByRole('tabpanel', { name: 'Semanal' });
  const monthly = page.getByRole('tabpanel', { name: 'Mensal' });
  await weekly.getByRole('spinbutton', { name: 'Meta para abordagens' }).fill('321');
  await page.getByRole('tab', { name: 'Mensal', exact: true }).click();
  await monthly.getByRole('spinbutton', { name: 'Meta para abordagens' }).fill('777');
  await page.getByRole('tab', { name: 'Semanal', exact: true }).click();
  await expect(weekly.getByRole('spinbutton', { name: 'Meta para abordagens' })).toHaveValue('321');

  await weekly.getByRole('button', { name: 'Adicionar indicador' }).click();
  await weekly.getByLabel(/^Nome do indicador /).fill('Conversas da equipe');
  await weekly.getByLabel(/^Meta do indicador /).fill('20');
  await weekly.getByLabel(/^Progresso do indicador /).fill('7');
  await weekly.getByRole('button', { name: 'Salvar metas' }).click();
  await expect(weekly.getByText('Meta semanal da equipe salva', { exact: false })).toBeVisible();
  await page.reload();
  await expect(weekly.getByRole('spinbutton', { name: 'Meta para abordagens' })).toHaveValue('321');
  await expect(weekly.getByLabel('Conversas da equipe: 7 de 20')).toBeVisible();

  await page.getByRole('button', { name: 'Opções das metas semanais' }).click();
  await page.getByRole('menuitem', { name: 'Importar metas de PDF' }).click();
  await weekly.locator('input[type="file"]').setInputFiles({ name: 'metas.pdf', mimeType: 'application/pdf', buffer: await goalsPdf() });
  // Typed indicators are only saved after the person has checked them.
  await weekly.getByRole('button', { name: 'Aplicar e salvar metas' }).click();
  await expect(weekly.getByText('Metas aplicadas e salvas neste ciclo.', { exact: false })).toBeVisible();
  await page.reload();
  await expect(weekly.getByRole('spinbutton', { name: 'Meta para abordagens' })).toHaveValue('25');
  await expect(weekly.getByLabel('Carros: 1 carros de 3 carros').or(weekly.getByLabel(/^Carros: 1.* de 3/))).toBeVisible();
  const saved = await db.goal.findFirstOrThrow({ where: { organizationId: company.id, periodKind: 'WEEKLY' } });
  expect(saved.approachesTarget).toBe(25);
  expect(saved.customGoals).toEqual(expect.arrayContaining([expect.objectContaining({ name: 'Carros', target: 3, current: 1, origin: 'pdf' }), expect.objectContaining({ name: 'Conversas da equipe', target: 20 })]));
});

test('o nome do perfil continua depois de navegar e recarregar', async ({ page, isMobile }) => {
  const company = await ownCompany(`fluxos-perfil-${isMobile ? 'cel' : 'pc'}`);
  await enter(page, company.email);
  await open(page, '/configuracoes');
  await page.getByLabel('Nome exibido').fill('Maria Persistente');
  await page.getByRole('button', { name: 'Salvar perfil' }).click();
  await expect(page.getByText('Perfil atualizado.')).toBeVisible();
  await goTo(page, isMobile, 'Metas');
  await expect(page).toHaveURL(/\/metas$/);
  await page.goto('/configuracoes');
  // While the page streams in, a hidden copy of the field exists for a moment.
  await expect(page.getByLabel('Nome exibido').locator('visible=true')).toHaveValue('Maria Persistente');
});

test('enquanto algo está a caminho, a tela avisa e não repete o pedido', async ({ page, isMobile }) => {
  const company = await ownCompany(`fluxos-espera-${isMobile ? 'cel' : 'pc'}`);
  let release = () => {};
  const hold = () => new Promise<void>((resolve) => { release = resolve; });

  // Signing in.
  await page.goto('/login');
  await page.getByLabel('E-mail').fill(company.email);
  await page.getByLabel('Senha', { exact: true }).fill(password);
  let gate = hold();
  await page.route('**/login*', async (route) => {
    if (route.request().method() === 'POST') await gate;
    await route.continue();
  });
  await page.getByRole('button', { name: 'Entrar' }).click();
  const pending = page.getByRole('button', { name: 'Entrando...' });
  await expect(pending).toBeDisabled();
  await expect(pending).toHaveAttribute('aria-busy', 'true');
  release();
  await page.waitForURL((url) => !url.pathname.startsWith('/login'));
  await page.unroute('**/login*');

  // A report that takes a moment: the other periods wait for it.
  await open(page, '/relatorios');
  gate = hold();
  await page.route((url) => url.pathname === '/relatorios' && url.searchParams.get('period') === 'day', async (route) => { await gate; await route.continue(); });
  const periods = page.getByRole('navigation', { name: 'Período do relatório' });
  await periods.getByRole('link', { name: 'Diário' }).click();
  await expect(periods.getByRole('status')).toHaveText('Abrindo relatório diário…');
  for (const name of ['Diário', 'Esta semana', 'Ciclo atual']) await expect(periods.getByRole('link', { name })).toHaveAttribute('aria-disabled', 'true');
  release();
  await expect(page.getByRole('heading', { level: 1, name: 'Relatório diário' })).toBeVisible();

  // Tapping the menu twice asks once.
  let asked = 0;
  gate = hold();
  await page.route((url) => url.pathname === '/equipe', async (route) => { asked += 1; await gate; await route.continue(); });
  if (isMobile) await page.getByRole('button', { name: 'Mais opções' }).click();
  const menu = isMobile ? page.getByRole('dialog', { name: 'Mais opções de navegação' }) : page.getByRole('navigation', { name: 'Navegação principal', exact: true });
  await menu.getByRole('link', { name: 'Equipe', exact: true }).evaluate((link: HTMLAnchorElement) => { link.click(); link.click(); });
  await expect(page.getByRole('status', { name: 'Navegação em andamento' })).toHaveText('Abrindo Equipe…');
  release();
  await expect(page.getByRole('heading', { level: 1, name: 'Equipe' })).toBeVisible();
  expect(asked).toBeLessThanOrEqual(1);
});

test('a gaveta do celular fecha com Esc e devolve o foco', async ({ page, isMobile }) => {
  test.skip(!isMobile, 'só no celular');
  await enter(page, account('aurora.dono').email);
  await open(page, '/crm');
  const more = page.getByRole('button', { name: /^Mais opções/ });
  await more.click();
  const drawer = page.getByRole('dialog', { name: 'Mais opções de navegação' });
  await expect(drawer).toBeVisible();
  await page.keyboard.press('Escape');
  await expect(drawer).toBeHidden();
  await expect(more).toBeFocused();
});

test('venda recusada pelo servidor mantém o que foi marcado e digitado', async ({ page, isMobile }) => {
  const company = await ownCompany(`fluxos-venda-${isMobile ? 'cel' : 'pc'}`);
  await db.serviceCatalogItem.create({ data: { organizationId: company.id, name: 'Lavagem', price: 100, billingType: 'ONE_TIME' } });
  const listed = await company.lead('Frota com Serviço', 'QUALIFIED');
  await company.lead('Frota sem Serviço', 'QUALIFIED');
  await enter(page, company.email);
  await open(page, '/crm');
  let fails = true;
  await page.route('**/api/leads/*', (route) => fails && route.request().method() === 'PATCH'
    ? route.fulfill({ status: 503, json: { error: 'Falha temporária na venda.' } }) : route.continue());

  let record = await openRecord(page, 'Frota com Serviço');
  await record.getByRole('button', { name: 'Venda', exact: true }).click();
  await record.getByRole('checkbox', { name: /^Lavagem/ }).check();
  await record.getByLabel('Preço nesta venda: Lavagem').fill('90,50');
  await record.getByRole('button', { name: 'Fechar negócio' }).click();
  await expect(record.getByRole('alert')).toContainText('Falha temporária na venda.');
  await expect(record.getByRole('checkbox', { name: /^Lavagem/ })).toBeChecked();
  await expect(record.getByLabel('Preço nesta venda: Lavagem')).toHaveValue('90,50');
  fails = false;
  await record.getByRole('button', { name: 'Fechar negócio' }).click();
  await expect(page.getByText(/agora está em Clientes ativos/)).toBeVisible();
  expect(Number((await db.lead.findUniqueOrThrow({ where: { id: listed.id } })).saleValue)).toBe(90.5);

  // Without a service of the catalog, the values are typed.
  await open(page, '/crm');
  record = await openRecord(page, 'Frota sem Serviço');
  await record.getByRole('button', { name: 'Venda', exact: true }).click();
  await record.getByRole('button', { name: 'Informar valores manualmente' }).click();
  await record.getByLabel('Valor manual da venda').fill('1.500');
  await record.getByLabel('Mensalidade (MRR) manual').fill('0');
  await record.getByRole('button', { name: 'Fechar negócio' }).click();
  await expect(page.getByText(/agora está em Clientes ativos/)).toBeVisible();
  const sale = await db.saleEvent.findFirstOrThrow({ where: { lead: { organizationId: company.id, name: 'Frota sem Serviço' } } });
  expect([Number(sale.saleValue), Number(sale.mrr)]).toEqual([1500, 0]);
});

test('ao voltar de outro aplicativo, o funil mostra o que mudou', async ({ page, isMobile }) => {
  const company = await ownCompany(`fluxos-volta-${isMobile ? 'cel' : 'pc'}`);
  await company.lead('Primeira Empresa', 'CONTACTED');
  await enter(page, company.email);
  await open(page, '/crm');
  await expect(page.getByRole('button', { name: 'Abrir detalhes de Primeira Empresa', exact: true })).toBeVisible();
  const visibility = (state: 'hidden' | 'visible') => page.evaluate((value) => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, value });
    document.dispatchEvent(new Event('visibilitychange'));
  }, state);
  await visibility('hidden');
  await company.lead('Empresa que Chegou Depois', 'CONTACTED');
  await visibility('visible');
  await expect(page.getByRole('button', { name: 'Abrir detalhes de Empresa que Chegou Depois', exact: true })).toBeVisible({ timeout: 10_000 });
});

test('abordar um resultado não tira a pessoa do lugar na lista', async ({ page, isMobile }) => {
  const company = await ownCompany(`fluxos-lugar-${isMobile ? 'cel' : 'pc'}`);
  const found = Array.from({ length: 20 }, (_, index) => business(`lugar-${isMobile}-${index}`, `Oficina ${String(index).padStart(2, '0')}`));
  await page.route('**/api/search?*', (route) => route.fulfill({ json: { businesses: found, searchId: 'lugar', hasMore: false } }));
  await enter(page, company.email);
  await open(page, '/pesquisa');
  await search(page);
  const chosen = card(page, 'Oficina 12');
  await chosen.getByRole('button', { name: 'Marcar como abordada' }).click();
  const save = chosen.getByRole('button', { name: 'Salvar abordagem' });
  await save.scrollIntoViewIfNeeded();
  const before = await page.evaluate(() => window.scrollY);
  expect(before).toBeGreaterThan(300);
  await save.click();
  await expect(chosen.getByRole('button', { name: 'Abrir no funil' })).toBeVisible();
  await expect(chosen.getByRole('button', { name: 'Marcar como abordada' })).toHaveCount(0);
  await expect(page).toHaveURL(/\/pesquisa$/);
  await expect(results(page)).toHaveCount(20);
  await expect(chosen).toBeInViewport();
});

test('um nome sem espaços não alarga o cartão para fora da coluna', async ({ page, isMobile }) => {
  const company = await ownCompany(`fluxos-nome-${isMobile ? 'cel' : 'pc'}`);
  await company.lead('Odontoespecializada_Centro', 'CONTACTED');
  await enter(page, company.email);
  await open(page, '/crm');
  const column = page.locator('[data-column="CONTACTED"]');
  const [columnBox, cardBox] = [await column.boundingBox(), await column.locator('[data-card]').boundingBox()];
  expect(cardBox!.width).toBeLessThanOrEqual(columnBox!.width);
});
