import { baseURL } from './support/env';
import { expect, open, test } from './support/fixtures';

const business = (device: string, index: number, name: string, extra: object = {}) => ({
  osmId: `overture/uso-${device}-${index}`, name: `${name} ${device}`, phone: '(19) 99999-0000', website: null, instagram: null, whatsapp: null,
  address: 'Rua de Teste, 123, Centro, Campinas - SP', category: 'car_detailing', latitude: -22.9, longitude: -47.06, source: 'Overture', alreadyWorked: false, ...extra
});

for (const theme of ['dark', 'light']) {
  test(`pesquisa e registro da primeira abordagem (${theme})`, async ({ page, capture }, testInfo) => {
    const device = `${testInfo.project.name} ${theme}`;
    const results = [business(device, 1, 'Estética Automotiva Brilho', { instagram: 'https://www.instagram.com/exemplo/', website: 'https://example.com' }), business(device, 2, 'Centro Automotivo com um nome comercial muito comprido para testar a quebra de linha')];
    let answer: { status?: number; headers?: Record<string, string>; json: object } = { json: { businesses: results, searchId: 'uso', hasMore: false } };
    // The real search reads outside sources; the answer is fictitious.
    await page.route('**/api/search?*', async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 1500));
      await route.fulfill(answer);
    });
    await page.context().addCookies([{ name: 'arvello_theme', value: theme, url: baseURL }]);

    await open(page, '/pesquisa');
    await capture(`pesquisa-vazia-${theme}`, { strict: true });
    await page.getByRole('button', { name: 'Mais filtros' }).click();
    await capture(`pesquisa-filtros-${theme}`, { strict: true });
    await page.getByRole('button', { name: 'Pronto', exact: true }).click();
    await page.getByLabel('Nicho').fill('estética automotiva');
    await page.getByRole('button', { name: 'Pesquisar', exact: true }).click();
    await expect(page.getByText('Procurando empresas.')).toBeVisible();
    await page.screenshot({ path: `${process.env.USAGE_OUT}/${testInfo.project.name}/pesquisa-carregando-${theme}.png` });
    await expect(page.getByRole('heading', { name: results[0].name })).toBeVisible();
    await capture(`pesquisa-resultados-${theme}`, { strict: true });

    const first = page.locator('article').filter({ hasText: results[0].name });
    await first.getByRole('button', { name: 'Marcar como abordada' }).click();
    await first.getByLabel('Canal').selectOption('WHATSAPP');
    await capture(`pesquisa-abordagem-${theme}`, { strict: true });
    await first.getByRole('button', { name: 'Salvar abordagem' }).click();
    await expect(first.getByText('Abordagem salva no funil.')).toBeVisible();
    await capture(`pesquisa-abordagem-salva-${theme}`, { strict: true });

    answer = { status: 429, json: { error: 'O limite diário de buscas pagas da sua empresa foi atingido. Tente de novo amanhã.' } };
    await page.getByRole('button', { name: 'Pesquisar', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'Limite de buscas de hoje atingido' })).toBeVisible();
    await capture(`pesquisa-limite-${theme}`, { strict: true });
    answer = { status: 503, json: { error: 'O Google Maps não respondeu agora. Tente de novo em instantes.' } };
    await page.getByRole('button', { name: 'Pesquisar', exact: true }).click();
    await expect(page.getByRole('heading', { name: 'A pesquisa não terminou' })).toBeVisible();
    // The 503 is the scenario itself, so this one is not held to zero errors.
    await capture(`pesquisa-erro-${theme}`);
    answer = { json: { businesses: [], searchId: 'vazio', hasMore: false } };
    await page.getByRole('button', { name: 'Tentar de novo' }).click();
    await expect(page.getByText('Nenhuma empresa nova nesta busca')).toBeVisible();
    await capture(`pesquisa-sem-resultado-${theme}`, { strict: true });

    // What was searched is offered again.
    await open(page, '/pesquisa');
    await expect(page.getByRole('region', { name: 'Buscas recentes' })).toContainText('estética automotiva');

    await open(page, '/crm');
    await expect(page.getByText(results[0].name).first()).toBeVisible();
  });
}

test('uma empresa com contato registrado não volta como nova ao trocar de página', async ({ page, context }, testInfo) => {
  const device = testInfo.project.name;
  const results = Array.from({ length: 31 }, (_, index) => business(device, 100 + index, `Lavagem ${String(index).padStart(2, '0')}`));
  await page.route('**/api/search?*', (route) => route.fulfill({ json: { businesses: results, searchId: 'contato', hasMore: false } }));
  await context.route('https://wa.me/**', (route) => route.fulfill({ body: 'ok' }));
  await open(page, '/pesquisa');
  await page.getByLabel('Nicho').fill('lavagem');
  await page.getByRole('button', { name: 'Pesquisar', exact: true }).click();
  const first = page.locator('article').first();
  const name = await first.getByRole('heading').innerText();

  const popup = page.waitForEvent('popup');
  await first.getByRole('link', { name: /^Abrir WhatsApp|^WhatsApp/ }).first().click();
  await (await popup).close();
  const visibility = (value: string) => page.evaluate((state) => {
    Object.defineProperty(document, 'visibilityState', { configurable: true, get: () => state });
    document.dispatchEvent(new Event('visibilitychange'));
  }, value);
  await visibility('hidden');
  await page.waitForTimeout(3_200);
  await visibility('visible');
  await page.getByRole('dialog', { name: 'Como foi?' }).getByRole('button', { name: /^Sem resposta/ }).click();
  await expect(page.getByText('Contato registrado no funil.')).toBeVisible();

  await page.getByRole('button', { name: 'Próxima' }).click();
  await expect(page.getByRole('heading', { name })).toHaveCount(0);
  // With the answered one gone, the company of the second page moved up to the only page left.
  await expect(page.locator('article')).toHaveCount(30);
  await expect(page.getByRole('heading', { name })).toHaveCount(0);
});
