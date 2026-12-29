import { expect, open, test } from './support/fixtures';

const business = (device: string, index: number, name: string) => ({
  osmId: `overture/uso-${device}-${index}`, name: `${name} ${device}`, phone: '(19) 99999-0000', website: null, instagram: null, whatsapp: null,
  address: 'Rua de Teste, 123, Centro, Campinas - SP', category: 'car_detailing', latitude: -22.9, longitude: -47.06, source: 'Overture', alreadyWorked: false
});

test('pesquisa e registro da primeira abordagem', async ({ page, capture }, testInfo) => {
  const device = testInfo.project.name;
  const results = [business(device, 1, 'Estética Automotiva Brilho'), business(device, 2, 'Centro Automotivo com um nome comercial muito comprido para testar a quebra de linha')];
  // The real search reads outside sources; the answer is fictitious.
  await page.route('**/api/search?*', (route) => route.fulfill({ json: { businesses: results, searchId: 'uso', hasMore: false } }));

  await open(page, '/pesquisa');
  await capture('pesquisa-vazia');
  await page.getByLabel('Nicho').fill('estética automotiva');
  await page.getByRole('button', { name: 'Pesquisar', exact: true }).click();
  await expect(page.getByRole('heading', { name: results[0].name })).toBeVisible();
  await capture('pesquisa-resultados');

  const first = page.locator('article').filter({ hasText: results[0].name });
  await first.getByRole('button', { name: 'Marcar como abordada' }).click();
  await first.getByLabel('Canal').selectOption('WHATSAPP');
  await capture('pesquisa-abordagem');
  await first.getByRole('button', { name: 'Salvar abordagem' }).click();
  await expect(first.getByText('Abordagem salva no funil.')).toBeVisible();
  await capture('pesquisa-abordagem-salva');
  await open(page, '/crm');
  await expect(page.getByText(results[0].name).first()).toBeVisible();
});
