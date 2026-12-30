import type { Page } from '@playwright/test';

import { baseURL } from './support/env';
import { expect, open, test, type ScreenRecord } from './support/fixtures';
import { simulateMapProvider } from './support/map-tiles';

const withoutMap = process.env.USAGE_MAP_KEY === '';

const business = (id: string, name: string, latitude: number | null, longitude: number | null, extra: object = {}) => ({
  osmId: `overture/mapa-${id}`, name, phone: '(19) 99999-0000', website: null, instagram: null, whatsapp: null,
  address: 'Rua de Teste, 123, Centro, Campinas - SP', category: 'car_detailing', latitude, longitude, source: 'Overture', alreadyWorked: false, ...extra
});

/** Spread over Campinas: one alone, two a few metres apart, two at the very same point, two without a place. */
const campinas = (suffix: string) => [
  business(`${suffix}-1`, `Brilho Automotivo ${suffix}`, -22.86, -47.02),
  business(`${suffix}-2`, `Oficina Vizinha ${suffix}`, -22.91, -47.07),
  business(`${suffix}-3`, `Lava Rápido Vizinho ${suffix}`, -22.9103, -47.0702),
  business(`${suffix}-4`, `Galeria Loja Um ${suffix}`, -22.94, -47.04),
  business(`${suffix}-5`, `Galeria Loja Dois com um nome comercial bem comprido ${suffix}`, -22.94, -47.04),
  business(`${suffix}-6`, `Sem Endereço ${suffix}`, null, null),
  business(`${suffix}-7`, `Coordenada Zerada ${suffix}`, 0, 0)
];

async function search(page: Page, businesses: object[]) {
  await page.route('**/api/search?*', (route) => route.fulfill({ json: { businesses, searchId: 'mapa', hasMore: false } }));
  await open(page, '/pesquisa');
  await page.getByLabel('Nicho').fill('estética automotiva');
  await page.getByRole('button', { name: 'Pesquisar', exact: true }).click();
  await expect(page.getByRole('heading', { name: (businesses[0] as { name: string }).name })).toBeVisible();
}

const openMap = async (page: Page) => {
  await page.getByRole('radio', { name: 'Mapa' }).click();
  await expect(page.locator('.research-marker').first()).toBeVisible();
};

/**
 * A card open over the map covers points on purpose, so those screens are held to everything the
 * strict mode checks except that; what may never be covered is the attribution.
 */
async function checkWithCard(page: Page, record: ScreenRecord) {
  const { contrast, touch, clipped, errors } = record;
  expect.soft({ contrast, touch, clipped, errors }, record.screen).toEqual({ contrast: [], touch: [], clipped: [], errors: [] });
  const attribution = page.locator('.leaflet-control-attribution');
  await attribution.scrollIntoViewIfNeeded();
  expect.soft(await attribution.evaluate((element) => [...element.querySelectorAll('a')].every((link) => {
    const box = link.getClientRects()[0];
    const top = document.elementFromPoint(box.left + box.width / 2, box.top + box.height / 2);
    return !top || element.contains(top) || Boolean(top.closest('nav'));
  })), `atribuição visível: ${record.screen}`).toBe(true);
}

test('sem a chave do mapa, a opção não existe na tela nem no HTML', async ({ page, capture }) => {
  test.skip(!withoutMap, 'só na rodada com USAGE_MAP_KEY vazia');
  await search(page, campinas('sem chave'));
  await expect(page.getByRole('radio', { name: 'Mapa' })).toHaveCount(0);
  await expect(page.getByRole('radiogroup', { name: 'Ver resultados como' })).toHaveCount(0);
  const html = await (await page.request.get('/pesquisa')).text();
  expect(html).not.toMatch(/geoapify/i);
  expect(html).not.toContain('Ver resultados como');
  await capture('mapa-sem-chave', { strict: true });
});

test.describe('mapa na pesquisa', () => {
  test.skip(withoutMap, 'precisa da chave fictícia');

  for (const theme of ['dark', 'light']) {
    test(`alternar, agrupar, tocar e abordar (${theme})`, async ({ page, capture, context }, testInfo) => {
      const touch = testInfo.project.use.hasTouch;
      const suffix = `${testInfo.project.name} ${theme}`;
      const provider = await simulateMapProvider(page);
      await context.addCookies([{ name: 'arvello_theme', value: theme, url: baseURL }]);
      const downloaded: Promise<string>[] = [];
      page.on('response', (response) => {
        if (/\.(js|css)(\?|$)/.test(response.url())) downloaded.push(response.text().catch(() => ''));
      });
      const leafletDownloaded = async () => (await Promise.all(downloaded)).some((text) => text.includes('leaflet-container'));

      await search(page, campinas(suffix));
      expect(await leafletDownloaded()).toBe(false);
      expect(provider.asked).toHaveLength(0);
      await openMap(page);
      expect(await leafletDownloaded()).toBe(true);

      await expect(page.getByText('2 empresas sem localização continuam na lista.')).toBeVisible();
      const attribution = page.locator('.leaflet-control-attribution');
      await expect(attribution).toContainText('Geoapify');
      await expect(attribution).toContainText('OpenStreetMap');
      // The provider learns the site and the area in view, never a company or the page.
      expect(provider.asked.length).toBeGreaterThan(0);
      for (const { url, referer } of provider.asked) {
        expect(url).toContain(theme === 'dark' ? '/dark-matter/' : '/osm-bright-grey/');
        expect(url).not.toMatch(/Brilho|Oficina|Galeria/);
        if (referer) expect(referer).toBe(`${baseURL}/`);
      }
      await capture(`mapa-${theme}`, { strict: true });

      // One alone: its card, with the same actions as in the list.
      const marker = page.getByRole('button', { name: `Brilho Automotivo ${suffix}, Estética automotiva` });
      const inMap = async () => {
        const [point, frame] = [await marker.boundingBox(), await page.locator('.research-map').boundingBox()];
        return { x: Math.round(point!.x - frame!.x), y: Math.round(point!.y - frame!.y) };
      };
      const before = await inMap();
      await (touch ? marker.tap() : marker.click());
      const card = page.getByRole('group', { name: `Brilho Automotivo ${suffix}` });
      await expect(card).toContainText('Nicho: Estética automotiva');
      await expect(card).toContainText('Rua de Teste, 123');
      await expect(card.getByRole('link', { name: `Abrir WhatsApp de Brilho Automotivo ${suffix}` })).toHaveAttribute('data-contact', /Brilho Automotivo/);
      await expect(card.getByRole('link', { name: `Ligar para Brilho Automotivo ${suffix}` })).toHaveAttribute('data-contact', /overture\/mapa-/);
      await expect(attribution).toBeInViewport();
      await checkWithCard(page, await capture(`mapa-cartao-${theme}`));
      await card.getByRole('button', { name: 'Marcar como abordada' }).click();
      await card.getByRole('button', { name: 'Salvar abordagem' }).click();
      await expect(card.getByText('Abordagem salva no funil.')).toBeVisible();
      await checkWithCard(page, await capture(`mapa-abordada-${theme}`));
      await page.keyboard.press('Escape');
      await expect(card).toHaveCount(0);
      await expect(marker).toBeFocused();
      // The map kept its place under the card (the page may have scrolled to show all of it).
      expect(await inMap()).toEqual(before);

      // Keyboard: the point has a name and answers to Enter.
      await page.keyboard.press('Enter');
      await expect(card.getByText('Abordagem salva no funil.').or(card.getByText('Já trabalhada no funil'))).toBeVisible();
      await card.getByRole('button', { name: 'Fechar' }).click();

      // Neighbours are one group until a tap zooms in on them.
      const group = page.getByRole('button', { name: '2 empresas nesta área. Aproximar' });
      await expect(group).toHaveText('2');
      await (touch ? group.tap() : group.click());
      await expect(page.getByRole('button', { name: `Oficina Vizinha ${suffix}, Estética automotiva` })).toBeVisible();
      await expect(page.getByRole('button', { name: `Lava Rápido Vizinho ${suffix}, Estética automotiva` })).toBeVisible();
      // Zoomed in, the points left outside the frame are cut by its edge: that is a map, not clipped text.
      const zoomed = await capture(`mapa-aproximado-${theme}`);
      expect.soft({ contrast: zoomed.contrast, touch: zoomed.touch, errors: zoomed.errors }).toEqual({ contrast: [], touch: [], errors: [] });

      // The same exact point: listed, since no zoom separates them. Opening the map again reframes it.
      await page.getByRole('radio', { name: 'Lista' }).click();
      await openMap(page);
      const same = page.getByRole('button', { name: '2 empresas no mesmo ponto. Ver nomes' });
      await (touch ? same.tap() : same.click());
      const names = page.getByRole('group', { name: '2 empresas no mesmo ponto' });
      await expect(names.getByRole('button', { name: /Galeria Loja/ })).toHaveCount(2);
      await checkWithCard(page, await capture(`mapa-mesmo-ponto-${theme}`));
      await names.getByRole('button', { name: /Galeria Loja Um/ }).click();
      await expect(page.getByRole('group', { name: `Galeria Loja Um ${suffix}` })).toContainText('Marcar como abordada');
      await page.getByRole('button', { name: 'Voltar aos nomes' }).click();
      await expect(names).toBeVisible();

      // The list has them all, the two without a place included.
      await page.getByRole('button', { name: 'Ver na lista' }).click();
      await expect(page.getByRole('radio', { name: 'Lista' })).toBeChecked();
      await expect(page.locator('article')).toHaveCount(7);
    });
  }

  test('o tema automático troca o mapa junto com o aparelho', async ({ page, context }) => {
    const provider = await simulateMapProvider(page);
    await context.addCookies([{ name: 'arvello_theme', value: 'auto', url: baseURL }]);
    await page.emulateMedia({ colorScheme: 'dark' });
    await search(page, campinas('auto'));
    await openMap(page);
    await expect.poll(() => provider.asked.some(({ url }) => url.includes('/dark-matter/'))).toBe(true);
    await page.emulateMedia({ colorScheme: 'light' });
    await expect.poll(() => provider.asked.some(({ url }) => url.includes('/osm-bright-grey/'))).toBe(true);
  });

  test('com animação ligada, tocar no grupo também aproxima', async ({ page }) => {
    await simulateMapProvider(page);
    await page.emulateMedia({ reducedMotion: 'no-preference' });
    await search(page, campinas('animado'));
    await openMap(page);
    await page.getByRole('button', { name: '2 empresas nesta área. Aproximar' }).click();
    await expect(page.getByRole('button', { name: 'Oficina Vizinha animado, Estética automotiva' })).toBeVisible();
  });

  test('se o mapa não baixar, a tela avisa e a lista continua', async ({ page }) => {
    await search(page, campinas('sem rede'));
    await page.route('**/_next/static/**', (route) => route.abort());
    await page.getByRole('radio', { name: 'Mapa' }).click();
    await expect(page.getByText('Não foi possível abrir o mapa')).toBeVisible();
    await page.getByRole('button', { name: 'Ver na lista' }).click();
    await expect(page.locator('article')).toHaveCount(7);
  });

  test('sem as imagens, os pontos e a lista continuam funcionando', async ({ page, capture }, testInfo) => {
    const provider = await simulateMapProvider(page, { failing: true });
    const suffix = `falha ${testInfo.project.name}`;
    await search(page, campinas(suffix));
    await openMap(page);
    await expect(page.getByText('Não foi possível carregar as imagens do mapa.')).toBeVisible();
    // The failed images are the scenario itself.
    await capture('mapa-sem-imagens');
    await page.getByRole('button', { name: `Brilho Automotivo ${suffix}, Estética automotiva` }).click();
    await expect(page.getByRole('group', { name: `Brilho Automotivo ${suffix}` })).toContainText('Marcar como abordada');
    await page.getByRole('button', { name: 'Fechar' }).click();
    provider.state.failing = false;
    await page.getByRole('button', { name: 'Tentar de novo' }).click();
    await expect(page.getByText('Não foi possível carregar as imagens do mapa.')).toHaveCount(0);
    await page.getByRole('radio', { name: 'Lista' }).click();
    await expect(page.locator('article')).toHaveCount(7);
  });

  test('500 pontos abrem agrupados e respondem', async ({ page, capture }) => {
    await simulateMapProvider(page);
    const many = Array.from({ length: 500 }, (_, index) => business(`muitas-${index}`, `Empresa ${String(index).padStart(3, '0')}`,
      -22.8 - (index % 25) * 0.008, -47.2 + Math.floor(index / 25) * 0.012, { phone: `(19) 9${String(80000000 + index)}` }));
    await search(page, many);
    const started = Date.now();
    await openMap(page);
    const opened = Date.now() - started;
    const inGroups = async () => (await page.locator('.research-marker').evaluateAll((markers) => markers.map((marker) => Number(marker.textContent) || 1))).reduce((sum, count) => sum + count, 0);
    expect(await inGroups()).toBe(500);
    expect(await page.locator('.research-marker').count()).toBeLessThan(200);
    await capture('mapa-500', { strict: true });
    const zoomIn = Date.now();
    await page.getByRole('button', { name: 'Aproximar', exact: true }).click();
    await expect.poll(inGroups).toBe(500);
    test.info().annotations.push({ type: '500 pontos', description: `abrir ${opened} ms, aproximar ${Date.now() - zoomIn} ms` });
    console.log(`[mapa] 500 pontos: abrir ${opened} ms, aproximar ${Date.now() - zoomIn} ms`);
    expect(opened).toBeLessThan(15_000);
  });
});
