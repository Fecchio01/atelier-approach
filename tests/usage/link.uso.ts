import type { Page } from '@playwright/test';
import { PrismaClient } from '@prisma/client';
import sharp from 'sharp';

import { baseURL, usageDatabaseUrl } from './support/env';
import { expect, open, signIn, test } from './support/fixtures';
import { account, companies, type CompanyKey } from './support/personas';
import { leadName } from './support/seed';

const db = new PrismaClient({ datasources: { db: { url: usageDatabaseUrl() } } });
test.afterAll(() => db.$disconnect());

/** A drawing in one colour on transparency, as the data URL the company keeps. */
const logo = async (fill: string) => `data:image/png;base64,${(await sharp(Buffer.from(`<svg xmlns="http://www.w3.org/2000/svg" width="480" height="140"><circle cx="70" cy="70" r="52" fill="none" stroke="${fill}" stroke-width="22"/><path d="M160 108V32h26l36 44V32h26v76h-26l-36-44v44zM272 108l34-76h28l34 76h-30l-4-12h-30l-4 12zm40-32h18l-9-24z" fill="${fill}"/></svg>`)).png().toBuffer()).toString('base64')}`;

async function dress(company: CompanyKey, data: { brandPrimary?: string; brandSecondary?: string; ink?: string; whatsapp: string | null }) {
  const { ink, ...rest } = data;
  await db.organization.update({ where: { id: companies[company].id }, data: { ...rest, ...(ink ? { logo: await logo(ink), logoTone: 'mixed' } : {}) } });
}

const leadOf = (company: CompanyKey, index: number) => db.lead.findFirstOrThrow({ where: { organizationId: companies[company].id, name: leadName(company, index) } });

/** A ready version, made through the same routes the record uses. */
async function readyVersion(page: Page, company: CompanyKey, index: number) {
  const lead = await leadOf(company, index);
  const services = await db.serviceCatalogItem.findMany({ where: { organizationId: companies[company].id, isActive: true }, orderBy: { name: 'asc' } });
  const validUntil = new Date(Date.now() + 10 * 864e5).toISOString();
  const made = await page.request.post(`/api/leads/${lead.id}/proposals`, { data: {
    items: services.map((service, order) => ({ serviceId: service.id, quantity: order ? 1 : 2 })), validUntil,
    deliveryTime: '15 dias após a aprovação', notes: 'Pagamento em duas vezes.\nSuporte por WhatsApp incluso.'
  } });
  expect(made.status()).toBe(200);
  const { version } = await made.json() as { version: { id: string } };
  expect((await page.request.post(`/api/leads/${lead.id}/proposals/${version.id}/approve`)).status()).toBe(200);
  return { lead, versionId: version.id, api: `/api/leads/${lead.id}/proposals/${version.id}/link` };
}

const opens = async (versionId: string) => (await db.proposalLink.findFirstOrThrow({ where: { versionId }, orderBy: { createdAt: 'desc' } })).openCount;

/** The page as a customer gets it: no session at all. */
async function visit(page: Page, path: string) {
  await page.context().clearCookies();
  await page.goto(path);
}

test.describe('da ficha ao cliente', () => {
  test.use({ persona: 'aurora.vendedor' });

  test('cria, manda, mostra a abertura, desliga e desfaz', async ({ page, capture, isMobile, playwright }) => {
    test.slow();
    await dress('aurora', { brandPrimary: '#0b1f4d', brandSecondary: '#f97316', ink: '#0b1220', whatsapp: '+5519999998888' });
    // Companies that the proposal scenarios leave alone: both run on the same database.
    const index = isMobile ? 9 : 8;
    const { lead, versionId } = await readyVersion(page, 'aurora', index);
    const name = leadName('aurora', index);
    const record = page.getByRole('dialog', { name, exact: true });
    const openRecord = async () => {
      await open(page, '/crm');
      await expect(async () => {
        await page.getByRole('button', { name: `Abrir detalhes de ${name}`, exact: true }).click();
        await expect(record).toBeVisible({ timeout: 3_000 });
      }).toPass();
      await record.getByRole('button', { name: 'Proposta', exact: true }).click();
    };

    await openRecord();
    await record.getByRole('button', { name: 'Criar link para o cliente' }).click();
    const block = record.getByRole('region', { name: 'Link para o cliente' });
    await expect(block.getByText('Ainda não foi aberta')).toBeVisible();
    await block.scrollIntoViewIfNeeded();
    await capture('link-ficha-ativo', { strict: true });
    const address = (await block.getByText(/\/p\/[\w-]{32}$/).textContent())!;
    const path = new URL(address).pathname;

    await page.context().grantPermissions(['clipboard-read', 'clipboard-write']);
    await block.getByRole('button', { name: 'Copiar link' }).click();
    await expect(page.getByText('Link copiado.')).toBeVisible();
    expect(await page.evaluate(() => navigator.clipboard.readText())).toBe(address);

    await block.getByRole('button', { name: 'Enviar pelo WhatsApp' }).click();
    await block.getByLabel('Mensagem').fill('Oi! Aqui está a proposta que combinamos.');
    const whatsapp = block.getByRole('link', { name: 'Abrir no WhatsApp' });
    const href = new URL((await whatsapp.getAttribute('href'))!);
    expect(href.host).toBe('wa.me');
    expect(href.searchParams.get('text')).toBe(`Oi! Aqui está a proposta que combinamos.\n${address}`);
    expect(await whatsapp.getAttribute('data-contact')).toContain(lead.id);
    await whatsapp.scrollIntoViewIfNeeded();
    await capture('link-ficha-mensagem', { strict: true });

    // Someone of the team looking at the page is not the customer.
    const team = page.waitForResponse((response) => response.url().endsWith('/aberta'));
    await page.goto(path);
    expect((await team).status()).toBe(204);
    expect(await opens(versionId)).toBe(0);

    // What a messaging app reads for its preview: no script runs, nothing is counted.
    const robot = await playwright.request.newContext({ baseURL, userAgent: 'WhatsApp/2.23' });
    const preview = await robot.get(path);
    const html = await preview.text();
    const flight = await (await robot.get(path, { headers: { RSC: '1' } })).text();
    expect(await opens(versionId)).toBe(0);
    expect(preview.headers()).toMatchObject({ 'x-robots-tag': 'noindex, nofollow', 'referrer-policy': 'no-referrer', 'x-frame-options': 'DENY', 'content-security-policy': "frame-ancestors 'none'" });
    expect(preview.headers()['cache-control']).toContain('private');
    expect(preview.headers()['cache-control']).toContain('no-store');
    expect(html).toContain('<title>Proposta de Aurora Climatização</title>');
    expect(html).toContain('content="noindex, nofollow"');
    const preview_tags = html.match(/<meta (?:property="og:|name="(?:description|twitter:))[^>]*>/g)!.join(' ');
    expect(preview_tags).not.toContain(name);
    expect(preview_tags).not.toContain('R$');
    const service = await db.serviceCatalogItem.findFirstOrThrow({ where: { organizationId: companies.aurora.id } });
    const version = await db.proposalVersion.findUniqueOrThrow({ where: { id: versionId } });
    for (const secret of [companies.aurora.id, lead.id, versionId, version.proposalId, service.id, account('aurora.vendedor').id, account('aurora.vendedor').name]) {
      expect(html, secret).not.toContain(secret);
      expect(flight, secret).not.toContain(secret);
    }
    await robot.dispose();

    const seen = page.waitForResponse((response) => response.url().endsWith('/aberta'));
    await visit(page, path);
    const sheet = page.getByRole('article', { name: 'Proposta' });
    await expect(sheet).toContainText(name);
    await expect(page.getByRole('link', { name: 'Chamar no WhatsApp' })).toHaveAttribute('href', /^https:\/\/wa\.me\/5519999998888\?text=/);
    await seen;
    await expect.poll(() => opens(versionId)).toBe(1);
    await capture('link-pagina-marca-escura', { strict: true });
    await page.mouse.wheel(0, 4000);
    await capture('link-pagina-marca-escura-fim', { strict: true });
    const download = page.waitForEvent('download');
    await page.getByRole('link', { name: 'Baixar PDF' }).click();
    expect((await download).suggestedFilename()).toBe('Proposta - Aurora Climatização.pdf');

    // Reloading is the same visit.
    const again = page.waitForResponse((response) => response.url().endsWith('/aberta'));
    await page.reload();
    await again;
    expect(await opens(versionId)).toBe(1);

    await signIn(page, 'aurora.vendedor');
    await openRecord();
    await expect(block.getByText(/^Aberta hoje às \d\d:\d\d$/)).toBeVisible();
    await block.scrollIntoViewIfNeeded();
    await capture('link-ficha-aberto', { strict: true });

    await block.getByRole('button', { name: 'Desligar link' }).click();
    await expect(record.getByText(/Link desligado hoje às/)).toBeVisible();
    await record.getByRole('button', { name: 'Criar novo link' }).scrollIntoViewIfNeeded();
    await capture('link-ficha-desligado', { strict: true });
    await page.getByRole('button', { name: 'Desfazer' }).click();
    await expect(block.getByText(address)).toBeVisible();

    await block.getByRole('button', { name: 'Desligar link' }).click();
    await record.getByRole('button', { name: 'Criar novo link' }).click();
    await expect(block.getByText(/\/p\/[\w-]{32}$/)).not.toHaveText(address);
    const fresh = new URL((await block.getByText(/\/p\/[\w-]{32}$/).textContent())!).pathname;

    await visit(page, path);
    await expect(page.getByRole('heading', { name: 'Este link não está mais disponível.' })).toBeVisible();
    await expect(page.locator('body')).not.toContainText(/Aurora|R\$/);
    expect(await page.title()).toBe('Proposta indisponível');
    await capture('link-pagina-desligada', { strict: true });

    await db.proposalLink.updateMany({ where: { versionId, disabledAt: null }, data: { expiresAt: new Date(Date.now() - 60_000) } });
    await page.goto(fresh);
    await expect(page.getByRole('heading', { name: 'Este link não está mais disponível.' })).toBeVisible();
    await expect(page.locator('body')).not.toContainText(/Aurora|R\$/);
    await capture('link-pagina-vencida', { strict: true });

    await signIn(page, 'aurora.vendedor');
    await openRecord();
    await expect(record.getByText(/O link venceu hoje às/)).toBeVisible();
    await record.getByRole('button', { name: 'Criar novo link' }).scrollIntoViewIfNeeded();
    await capture('link-ficha-vencido', { strict: true });
  });
});

for (const [brand, company, look] of [
  ['clara', 'horizonte', { brandPrimary: '#fde047', brandSecondary: '#38bdf8', ink: '#111111', whatsapp: null }],
  ['padrao', 'arvello', { whatsapp: '+5521999997777' }]
] as const) {
  test.describe(`página com a marca ${brand}`, () => {
    test.use({ persona: `${company}.dono` });

    test('nome, logo e cores da empresa', async ({ page, capture, isMobile }) => {
      await dress(company, look);
      const { api } = await readyVersion(page, company, isMobile ? 1 : 0);
      const { link } = await (await page.request.post(api)).json() as { link: { path: string } };
      await visit(page, link.path);
      await expect(page.getByRole('article', { name: 'Proposta' })).toContainText(companies[company].name);
      await expect(page.getByRole('link', { name: 'Chamar no WhatsApp' })).toHaveCount(look.whatsapp ? 1 : 0);
      await capture(`link-pagina-marca-${brand}`, { strict: true });
    });
  });
}

test.describe('número da empresa', () => {
  test.use({ persona: 'aurora.dono' });

  test('o dono preenche em Configurações', async ({ page, capture }) => {
    await dress('aurora', { whatsapp: null });
    await open(page, '/configuracoes');
    await page.getByRole('tab', { name: /Comercial/ }).click();
    const field = page.getByLabel('WhatsApp para clientes');
    const save = page.locator('form').filter({ has: field }).getByRole('button', { name: 'Salvar' });
    await field.fill('9999');
    await save.click();
    await expect(page.getByText('Confira o WhatsApp')).toBeVisible();
    await field.fill('(19) 99999-8888');
    await field.evaluate((element) => element.scrollIntoView({ block: 'center' }));
    await capture('link-configuracoes', { strict: true });
    await save.click();
    await expect(page.getByText('Dados da empresa salvos.')).toBeVisible();
    await expect.poll(async () => (await db.organization.findUniqueOrThrow({ where: { id: companies.aurora.id } })).whatsapp).toBe('+5519999998888');
  });
});
