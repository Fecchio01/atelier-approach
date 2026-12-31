/*
 * Every screen, window and state in black, light and three company brands (dark, light, very
 * saturated), held to the strict audit. Captures go to `<USAGE_OUT>/<look>/<device>/`.
 * APARENCIA_LOOKS=preto,clara-claro limits a run to some looks.
 */
import type { Locator, Page } from '@playwright/test';
import { PrismaClient } from '@prisma/client';

import { baseURL, usageDatabaseUrl } from './support/env';
import { expect, open, test } from './support/fixtures';
import { simulateMapProvider } from './support/map-tiles';
import { companies } from './support/personas';
import { leadName } from './support/seed';

const brands = {
  padrao: { brandPrimary: null, brandSecondary: null },
  escura: { brandPrimary: '#0b1f4d', brandSecondary: '#f97316' },
  clara: { brandPrimary: '#fde047', brandSecondary: '#38bdf8' },
  saturada: { brandPrimary: '#ff00aa', brandSecondary: '#00e5ff' }
} as const;

type Look = { name: string; brand: keyof typeof brands; theme: 'dark' | 'light' };
const looks: Look[] = [
  { name: 'preto', brand: 'padrao', theme: 'dark' },
  { name: 'claro', brand: 'padrao', theme: 'light' },
  ...(['escura', 'clara', 'saturada'] as const).flatMap((brand) => [
    { name: `${brand}-preto`, brand, theme: 'dark' as const },
    { name: `${brand}-claro`, brand, theme: 'light' as const }
  ])
];
const wanted = process.env.APARENCIA_LOOKS?.split(',');
const chosen = looks.filter((look) => !wanted || wanted.includes(look.name));

const database = () => new PrismaClient({ datasources: { db: { url: usageDatabaseUrl() } } });
let db: ReturnType<typeof database>;
test.beforeAll(() => { db = database(); });
test.afterAll(async () => {
  await db.organization.update({ where: { id: companies.aurora.id }, data: brands.padrao });
  await db.organization.update({ where: { id: companies.nova.id }, data: { ...brands.padrao, onboardedAt: null } });
  await db.notificationPreference.deleteMany();
  await db.$disconnect();
});

const useTheme = (page: Page, theme: 'dark' | 'light') => page.context().addCookies([{ name: 'arvello_theme', value: theme, url: baseURL }]);
const dialog = (page: Page, name: string | RegExp) => page.getByRole('dialog', { name, exact: typeof name === 'string' });

/** A tap made before the screen is interactive does nothing: repeat until it has an effect. */
async function tapUntil(control: Locator, result: Locator) {
  await expect(async () => {
    if (!await result.isVisible()) await control.click({ timeout: 3_000 });
    await expect(result).toBeVisible({ timeout: 3_000 });
  }).toPass({ timeout: 30_000 });
}

const found = [
  ['Barbearia Navalha de Ouro', -22.86, -47.02],
  ['Barbearia do Zé', -22.91, -47.07],
  ['Barbearia com um nome comercial muito comprido para testar a quebra de linha', -22.94, -47.04]
].map(([name, latitude, longitude], index) => ({
  osmId: `overture/aparencia-${index}`, name, latitude, longitude, phone: '(19) 99999-0000', website: index ? null : 'https://example.com',
  instagram: null, whatsapp: index ? null : 'https://wa.me/5519999990000', address: 'Rua de Teste, 123, Centro, Campinas - SP', category: 'barber', source: 'Overture', alreadyWorked: false
}));

/** Main screens, one address each. */
const screens: [string, string][] = [
  ['hoje', '/'], ['painel', '/painel'], ['funil', '/crm'], ['pesquisa', '/pesquisa'], ['metas', '/metas'], ['darwin', '/agentes'],
  ['financeiro', '/financeiro'], ['relatorios', '/relatorios'], ['equipe', '/equipe'], ['configuracoes', '/configuracoes']
];

for (const look of chosen) {
  test.describe(`aparência ${look.name}`, () => {
    test.use({ persona: 'aurora.dono' });
    test.beforeEach(async ({ page }) => {
      await db.organization.update({ where: { id: companies.aurora.id }, data: brands[look.brand] });
      // One switch on and two off, so both states of the notices are seen.
      await db.notificationPreference.upsert({ where: { memberId: 'aurora-dono' }, update: { followUp: true }, create: { memberId: 'aurora-dono', organizationId: companies.aurora.id, followUp: true } });
      await useTheme(page, look.theme);
      // Nothing is searched from here.
      await page.route('**/api/agents/campaigns/resume-today', (route) => route.fulfill({ json: { resumed: false, reason: 'resumed_recently' } }));
    });

    test('telas principais e menus', async ({ page, capture, isMobile }) => {
      test.slow();
      const shot = (name: string) => capture(`${look.name}/${name}`, { strict: true });
      for (const [name, path] of screens) {
        await open(page, path);
        await shot(name);
      }

      await open(page, '/painel');
      await tapUntil(page.getByRole('button', { name: 'Mais ações do painel' }), page.getByRole('menu'));
      await shot('painel-menu');

      await open(page, '/configuracoes');
      const notices = page.getByRole('region', { name: 'Avisos no celular' });
      await expect(notices.getByRole('switch')).toHaveCount(3);
      await notices.scrollIntoViewIfNeeded();
      await shot('config-avisos');

      // A notice of an account this device cannot open.
      await page.goto('/avisos/abrir?conta=alguem-de-fora&para=darwin');
      await expect(page.getByRole('heading', { level: 1, name: 'Entre na conta do aviso' })).toBeVisible();
      await shot('aviso-conta-fora');

      await open(page, '/financeiro');
      await tapUntil(page.getByRole('button', { name: 'Mais ações do financeiro' }), page.getByRole('menu'));
      await shot('exportar-menu');

      await open(page, '/equipe');
      await tapUntil(page.getByRole('button', { name: 'Opções de Diego Prado' }), page.getByRole('menu'));
      await shot('equipe-menu');
      await page.getByRole('menuitem', { name: 'Remover da equipe' }).click();
      await expect(dialog(page, 'Remover Diego Prado?')).toBeVisible();
      await shot('equipe-remover');

      await open(page, '/equipe');
      const search = isMobile
        ? page.getByRole('navigation', { name: 'Navegação principal mobile' }).getByRole('button', { name: 'Buscar' })
        : page.locator('aside').getByRole('button', { name: /^Buscar/ });
      await tapUntil(search, dialog(page, 'Busca'));
      await shot('busca');
      await dialog(page, 'Busca').getByRole('combobox').fill('sorriso');
      await expect(dialog(page, 'Busca').getByRole('option').first()).toBeVisible();
      await shot('busca-resultados');
      await dialog(page, 'Busca').getByRole('combobox').fill('zzzz nada');
      await shot('busca-vazia');

      await open(page, '/equipe');
      if (isMobile) {
        await tapUntil(page.getByRole('button', { name: 'Mais opções' }), dialog(page, 'Mais opções de navegação'));
        await shot('gaveta');
        await dialog(page, 'Mais opções de navegação').getByRole('button', { name: 'Contas' }).click();
      } else {
        await page.getByRole('button', { name: /^Contas: / }).click();
      }
      await expect(dialog(page, /^(Contas|Sua conta)$/).getByRole('button', { name: 'Adicionar conta' })).toBeVisible();
      await shot('contas');

      await open(page, '/equipe');
      await tapUntil(page.getByRole('button', { name: /^Abrir conversa com Darwin/ }), dialog(page, 'Darwin'));
      await shot('darwin-conversa');
    });

    test('funil: menus, ações, clientes e janelas', async ({ page, capture }) => {
      test.slow();
      const shot = (name: string) => capture(`${look.name}/${name}`, { strict: true });
      await open(page, '/crm');
      await tapUntil(page.getByRole('button', { name: `Opções de ${leadName('aurora', 6)}` }), page.getByRole('menu'));
      await shot('funil-cartao-menu');
      await page.keyboard.press('Escape');
      await tapUntil(page.getByRole('button', { name: 'Filtrar e ordenar' }), page.getByRole('menu'));
      await shot('funil-filtros');
      await page.keyboard.press('Escape');
      await page.getByRole('region', { name: 'Lixeira', exact: true }).scrollIntoViewIfNeeded();
      await shot('funil-lixeira');
      await page.getByRole('button', { name: 'Esvaziar lixeira' }).click();
      await expect(page.getByRole('alertdialog', { name: 'Esvaziar lixeira?' })).toBeVisible();
      await shot('funil-esvaziar');
      await page.getByRole('button', { name: 'Cancelar', exact: true }).click();

      await page.getByRole('tab', { name: 'Ações' }).click();
      await expect(page.getByRole('tabpanel').getByText('Enviar material pelo WhatsApp').first()).toBeVisible();
      await shot('funil-acoes');
      await page.getByRole('button', { name: 'Nova ação' }).first().click();
      await shot('funil-nova-acao');
      await page.getByRole('form', { name: 'Nova ação' }).getByRole('button', { name: 'Fechar' }).click();
      await page.getByRole('button', { name: 'Calendário' }).click();
      await shot('funil-calendario');
      await page.getByRole('tab', { name: /Clientes ativos/ }).click();
      await expect(page.getByRole('tabpanel').getByText(leadName('aurora', 10)).first()).toBeVisible();
      await shot('funil-clientes');
      await page.getByRole('button', { name: 'Adicionar cliente' }).click();
      await expect(page.getByRole('dialog')).toBeVisible();
      await shot('funil-adicionar-cliente');
    });

    test('ficha: todas as abas e janelas', async ({ page, capture }) => {
      test.slow();
      const shot = (name: string) => capture(`${look.name}/${name}`, { strict: true });
      await open(page, '/crm');
      const name = leadName('aurora', 3);
      const record = dialog(page, name);
      await tapUntil(page.getByRole('button', { name: `Abrir detalhes de ${name}`, exact: true }), record);
      await expect(record.getByText('Carregando detalhes')).toHaveCount(0);
      await shot('ficha-resumo');
      const sections = record.getByRole('navigation', { name: 'Seções da ficha' }).getByRole('button');
      for (const [tab, screen] of [['Histórico', 'historico'], ['Venda', 'venda'], ['Proposta', 'proposta'], ['Cadência', 'cadencia']]) {
        await sections.filter({ hasText: tab }).click();
        await page.waitForLoadState('networkidle');
        await shot(`ficha-${screen}`);
      }
      await sections.filter({ hasText: 'Proposta' }).click();
      const make = record.getByRole('button', { name: 'Fazer proposta' });
      if (await make.first().isVisible()) {
        await make.first().click();
        const form = record.getByRole('region', { name: 'Fazer proposta' });
        await form.getByRole('checkbox', { name: 'Site institucional' }).check();
        await shot('ficha-proposta-nova');
        await form.getByRole('button', { name: 'Ver prévia' }).click();
        await expect(record.getByRole('article', { name: 'Prévia da proposta' })).toBeVisible();
        await shot('ficha-proposta-previa');
      }
      await sections.filter({ hasText: 'Resumo' }).click();
      await record.getByRole('button', { name: 'Mensagens prontas' }).click();
      await shot('ficha-mensagens');
      await open(page, '/crm');
      await tapUntil(page.getByRole('button', { name: `Abrir detalhes de ${name}`, exact: true }), record);
      await record.getByRole('button', { name: 'Criar ação' }).click();
      await shot('ficha-nova-acao');
      await record.getByRole('button', { name: 'Fechar', exact: true }).click();
      await record.getByRole('button', { name: 'Mais opções' }).click();
      await shot('ficha-menu');
      await record.getByRole('menuitem', { name: 'Devolver para pesquisa' }).click();
      await expect(record.getByRole('alertdialog')).toBeVisible();
      await shot('ficha-devolver');
      await page.keyboard.press('Escape');
      await record.getByRole('button', { name: 'Descartar empresa', exact: true }).click();
      await expect(dialog(page, 'Descartar empresa do funil?')).toBeVisible();
      await shot('ficha-motivo');
    });

    test('configurações e metas: todas as partes', async ({ page, capture }) => {
      test.slow();
      const shot = (name: string) => capture(`${look.name}/${name}`, { strict: true });
      await open(page, '/configuracoes');
      await page.getByRole('tab', { name: 'Segurança' }).click();
      await page.getByRole('button', { name: 'Alterar senha' }).click();
      await shot('config-seguranca');
      await page.getByRole('tab', { name: 'Comercial' }).click();
      const parts = page.getByRole('radiogroup', { name: 'Parte das configurações comerciais' });
      for (const [part, screen] of [['Empresa', 'empresa'], ['Marca', 'marca'], ['Serviços', 'servicos'], ['Mensagens', 'mensagens'], ['Retorno', 'retorno']]) {
        await parts.getByRole('radio', { name: part }).click();
        await page.waitForLoadState('networkidle');
        await shot(`config-${screen}`);
      }
      await page.getByRole('tab', { name: 'Automação' }).click();
      await page.getByRole('radio', { name: /Escolher meus nichos/ }).check();
      await shot('config-automacao');

      await open(page, '/metas');
      await page.getByRole('tab', { name: 'Mensal', exact: true }).click();
      await shot('metas-mensal');
      await page.getByRole('tab', { name: 'Semanal', exact: true }).click();
      await tapUntil(page.getByRole('button', { name: 'Opções das metas semanais' }), page.getByRole('menu'));
      await shot('metas-menu');
      await page.getByRole('menuitem', { name: 'Importar metas de PDF' }).click();
      await shot('metas-importar');
      await page.getByRole('button', { name: 'Opções das metas semanais' }).click();
      await page.getByRole('menuitem', { name: 'Encerrar ciclo' }).click();
      await expect(dialog(page, 'Encerrar ciclo semanal?')).toBeVisible();
      await shot('metas-encerrar');

      await open(page, '/relatorios#importar');
      await shot('relatorios-importar');
    });

    test('pesquisa com resultados e mapa', async ({ page, capture }) => {
      test.skip(process.env.USAGE_MAP_KEY === '', 'precisa da chave fictícia');
      await simulateMapProvider(page);
      await page.route('**/api/search?*', (route) => route.fulfill({ json: { businesses: found, searchId: 'aparencia', hasMore: false } }));
      await open(page, '/pesquisa');
      await page.getByLabel('Nicho').fill('barbearia');
      await page.getByRole('button', { name: 'Pesquisar', exact: true }).click();
      await expect(page.getByRole('heading', { name: found[0].name as string })).toBeVisible();
      await capture(`${look.name}/pesquisa-resultados`, { strict: true });
      await page.getByRole('radio', { name: 'Mapa' }).click();
      await expect(page.locator('.research-marker').first()).toBeVisible();
      await capture(`${look.name}/pesquisa-mapa`, { strict: true });
    });

    test('carregando, erro e endereço inexistente', async ({ page, capture, errors }) => {
      test.slow();
      const shot = (name: string) => capture(`${look.name}/${name}`, { strict: true });

      // Loading: a lock on a table of this throwaway database holds the data, and the placeholder stays.
      // The server has a single connection: when the locked query gets it before the frame's own
      // queries do, the whole page fails instead, so that attempt is thrown away and made again.
      for (const [table, path, screen] of [['SaleEvent', '/financeiro', 'carregando-financeiro'], ['Lead', '/crm', 'carregando-funil'], ['SaleEvent', '/relatorios', 'carregando-relatorios'], ['Goal', '/metas', 'carregando']]) {
        await expect(async () => {
          await db.$transaction(async (locked) => {
            await locked.$executeRawUnsafe(`LOCK TABLE "atelier"."${table}" IN ACCESS EXCLUSIVE MODE`);
            await page.goto(path, { waitUntil: 'commit' });
            await expect(page.getByRole('status', { name: /Carregando/ }).or(page.locator('section[aria-busy="true"]')).first()).toBeVisible({ timeout: 8_000 });
            errors.length = 0;
            await shot(screen);
          }, { timeout: 60_000 });
        }).toPass({ timeout: 120_000 });
        await page.waitForLoadState('load');
      }

      // Errors: a table of this throwaway database goes missing for a moment.
      for (const [table, path, screen] of [['Goal', '/metas', 'erro'], ['SaleEvent', '/relatorios', 'erro-relatorios']]) {
        await db.$executeRawUnsafe(`ALTER TABLE "atelier"."${table}" RENAME TO "${table}_off"`);
        try {
          await page.goto(path);
          await expect(page.getByRole('button', { name: 'Tentar novamente' })).toBeVisible();
          errors.length = 0;
          await shot(screen);
        } finally {
          await db.$executeRawUnsafe(`ALTER TABLE "atelier"."${table}_off" RENAME TO "${table}"`);
        }
      }

      await page.goto('/pagina-que-nao-existe');
      await expect(page.getByRole('heading', { name: 'Página não encontrada' })).toBeVisible();
      errors.length = 0;
      await shot('nao-encontrada');
    });
  });

  test.describe(`vazio ${look.name}`, () => {
    test.use({ persona: 'nova.dono' });

    test('empresa sem nenhum dado', async ({ page, capture }) => {
      test.slow();
      await db.organization.update({ where: { id: companies.nova.id }, data: { ...brands[look.brand], onboardedAt: new Date() } });
      await useTheme(page, look.theme);
      // The new company has no leads: those of the seed are only in the companies already set up.
      for (const [name, path] of screens.filter(([name]) => name !== 'configuracoes' && name !== 'equipe')) {
        await open(page, path);
        await capture(`${look.name}/vazio-${name}`, { strict: true });
      }
      await open(page, '/crm');
      await page.getByRole('tab', { name: 'Ações' }).click();
      await capture(`${look.name}/vazio-funil-acoes`, { strict: true });
      await page.getByRole('tab', { name: /Clientes ativos/ }).click();
      await capture(`${look.name}/vazio-funil-clientes`, { strict: true });
      await db.organization.update({ where: { id: companies.nova.id }, data: { ...brands.padrao, onboardedAt: null } });
    });
  });
}

// Entry screens always wear the product colours: only the theme changes.
for (const look of chosen.filter((item) => item.brand === 'padrao')) {
  test.describe(`entrada ${look.name}`, () => {
    test.use({ persona: null });

    test('entrada, cadastro, convite, senha e proposta indisponível', async ({ page, capture }) => {
      test.slow();
      await useTheme(page, look.theme);
      const shot = (name: string) => capture(`${look.name}/${name}`, { strict: true });
      for (const [name, path] of [['entrada', '/login'], ['cadastro', '/cadastro'], ['convite', '/convite/aurora-convite'], ['convite-invalido', '/convite/nao-existe'], ['senha-pedir', '/esqueci-a-senha'], ['senha-link-invalido', '/redefinir-senha'], ['senha-nova', `/redefinir-senha#${'a'.repeat(43)}`], ['proposta-indisponivel', `/p/${'a'.repeat(32)}`]]) {
        await page.goto('about:blank');
        await page.goto(path);
        await expect(page.getByRole('heading', { level: 1 }).first()).toBeVisible();
        await shot(name);
      }
      await open(page, '/login');
      await page.getByLabel('E-mail').fill('ninguem@aurora.test');
      await page.getByLabel('Senha', { exact: true }).fill('senha-errada');
      await page.getByRole('button', { name: 'Entrar' }).click();
      await expect(page.getByRole('alert').filter({ hasText: 'não conferem' })).toBeVisible();
      await shot('entrada-senha-errada');
    });
  });

  test.describe(`primeiro cadastro ${look.name}`, () => {
    test.use({ persona: 'nova.dono' });

    test('configuração inicial', async ({ page, capture }) => {
      await db.organization.update({ where: { id: companies.nova.id }, data: { ...brands.padrao, onboardedAt: null } });
      await useTheme(page, look.theme);
      await page.goto('/configurar-empresa');
      await expect(page.getByText('1 de 5')).toBeVisible();
      await capture(`${look.name}/configurar-empresa`, { strict: true });
      await page.getByText('Cores e logo (opcional)').click();
      await capture(`${look.name}/configurar-empresa-cores`, { strict: true });
    });
  });
}

/*
 * Narrow to wide, and the text of the system at 200%. Black and light with the default brand:
 * the brand changes no size.
 */
const widths = { cel: [320, 390, 768], pc: [1024, 1440] } as const;

test.describe('larguras e texto ampliado', () => {
  test.use({ persona: 'aurora.dono' });

  for (const theme of ['dark', 'light'] as const) {
    test(`telas principais em várias larguras (${theme})`, async ({ page, capture }, testInfo) => {
      test.setTimeout(900_000);
      await useTheme(page, theme);
      await db.organization.update({ where: { id: companies.aurora.id }, data: brands.padrao });
      const device = testInfo.project.name as keyof typeof widths;
      const mode = theme === 'dark' ? 'preto' : 'claro';
      for (const width of widths[device]) {
        await page.setViewportSize({ width, height: width < 500 ? 700 : 900 });
        for (const [name, path] of screens) {
          await open(page, path);
          await capture(`largura-${mode}/${name}-${width}`, { strict: true });
        }
      }
    });

    test(`texto a 200% (${theme})`, async ({ page, capture }) => {
      test.setTimeout(900_000);
      await useTheme(page, theme);
      const mode = theme === 'dark' ? 'preto' : 'claro';
      const enlarge = () => page.addStyleTag({ content: 'html { font-size: 200% !important; }' });
      // Each choice keeps its whole word, inside the screen.
      const fits = (name: string) => expect.poll(() => page.getByRole('navigation', { name, exact: true }).locator('a, button')
        .evaluateAll((items) => items.filter((item) => item.scrollWidth > item.clientWidth || item.getBoundingClientRect().right > window.innerWidth).map((item) => item.textContent))).toEqual([]);
      for (const [name, path] of screens) {
        await open(page, path);
        await enlarge();
        if (name === 'painel') await fits('Período do dashboard');
        await capture(`texto200-${mode}/${name}`, { strict: true });
      }
      await open(page, '/crm');
      const lead = leadName('aurora', 3);
      await tapUntil(page.getByRole('button', { name: `Abrir detalhes de ${lead}`, exact: true }), dialog(page, lead));
      await enlarge();
      await fits('Contato');
      await capture(`texto200-${mode}/ficha`, { strict: true });
    });
  }
});
