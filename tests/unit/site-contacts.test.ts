import { afterEach, describe, expect, test, vi } from 'vitest';

import { addSiteContacts, extractSiteContacts } from '../../lib/site-contacts';

// Pages are served by the stubbed fetch; the address rules have their own tests in safe-fetch.
vi.mock('../../lib/safe-fetch', () => ({ safeFetch: (url: string) => fetch(url, { redirect: 'manual' }) }));

const wa = (number: string) => `https://api.whatsapp.com/send?phone=${number}`;
const home = `<title>Donana Restaurante</title><a href="/unidades">Unidades</a><a href="https://instagram.com/donanarestaurante/">ig</a>
  <a href="${wa('5571982353354')}">Vilas do Atl&acirc;ntico</a><a href="${wa('557121323363')}">Rio Vermelho</a>`;
const units = `<title>Donana Restaurante</title>
  <a href="https://www.google.com/maps/place/Donana/@-12.88,-38.30,17z/data=!8m2!3d-12.8829!4d-38.3029">mapa</a><a href="${wa('5571982353354')}">WhatsApp</a>
  <a href="https://maps.app.goo.gl/praia">mapa</a><a href="${wa('5571996457510')}">WhatsApp</a>
  <a href="https://maps.app.goo.gl/rio">mapa</a><a href="${wa('557121323363')}">WhatsApp</a>`;
const pins: Record<string, string> = {
  'https://maps.app.goo.gl/praia': 'https://www.google.com/maps/place/Donana+-+Praia+do+Forte/@-12.5,-38.0,17z/data=!8m2!3d-12.5772!4d-38.0036',
  'https://maps.app.goo.gl/rio': 'https://www.google.com/maps/place/Donana+-+Rio+Vermelho/@-13.0,-38.4,17z/data=!8m2!3d-13.0143!4d-38.4854'
};
const site = (unitsPage: string) => vi.fn(async (url: string) => pins[url]
  ? new Response(null, { status: 302, headers: { location: pins[url] } })
  : new Response(url.endsWith('/unidades') ? unitsPage : home, { status: 200 }));
const unit = (name: string, latitude: number, longitude: number, website: string | null = 'http://donana.com.br') =>
  ({ osmId: `${name}${latitude}`, name, latitude, longitude, address: null, phone: '(71) 3676-0473', instagram: null, website });

describe('contacts confirmed by the official site', () => {
  afterEach(() => vi.unstubAllGlobals());

  test('gives each unit the number published for its location, and nothing to the rest', async () => {
    vi.stubGlobal('fetch', site(units));
    const found = await addSiteContacts([
      unit('Donana Restaurante', -12.5775, -38.0040, null), unit('Donana - Mercado do Rio Vermelho', -13.0130, -38.4870),
      unit('Donana Restaurante', -13.0100, -38.4920, null), unit('Donana', -12.9864, -38.4740), unit('Sorveteria Donana', -12.5772, -38.0036, null),
      unit('Donana Vilas', -12.8829, -38.3029),
      unit('Donana - Mercado do Rio Vermelho', -13.0034, -38.4797, null)
    ], 1_000);
    // The record at Brotas points to the chain's site, but the site lists no unit there.
    expect(found.map((item) => item.latitude)).not.toContain(-12.9864);
    // Listings without a site next to a unit that already has its record are leftovers.
    expect(found.map((item) => item.latitude)).not.toContain(-13.0100);
    expect(found.map((item) => item.latitude)).not.toContain(-13.0034);
    const [praia, near, shop] = found;

    expect(praia).toMatchObject({ whatsapp: 'https://wa.me/5571996457510', instagram: 'https://instagram.com/donanarestaurante/', website: 'http://donana.com.br' });
    expect(near.whatsapp).toBe('https://wa.me/557121323363');
    expect(shop).toMatchObject({ name: 'Sorveteria Donana', instagram: null });
  });

  test('assigns nothing when the pairing disagrees with the labels on the site', async () => {
    vi.stubGlobal('fetch', site(units.replace(wa('557121323363'), wa('5571900000000'))));
    const [market] = await addSiteContacts([unit('Donana', -13.0143, -38.4854)], 1_000);

    expect(market).not.toHaveProperty('whatsapp');
    expect(market.instagram).toBeNull();
  });

  test('does not follow a redirect to another host', async () => {
    const fetch = vi.fn(async () => new Response(null, { status: 302, headers: { location: 'http://169.254.169.254/latest' } }));
    vi.stubGlobal('fetch', fetch);
    const [only] = await addSiteContacts([unit('Donana', -13, -38)], 1_000);

    expect(fetch).toHaveBeenCalledTimes(1);
    expect(only.instagram).toBeNull();
  });
});

test('finds the photo however the site announces it', () => {
  const image = (head: string) => extractSiteContacts({ url: 'https://x.com/', html: head }).image;
  expect(image('<meta content="/a.jpg" property="og:image">')).toBe('https://x.com/a.jpg');
  expect(image('<meta name="twitter:image" content="https://x.com/b.jpg">')).toBe('https://x.com/b.jpg');
  expect(image('<script type="application/ld+json">{"image":"https:\\/\\/x.com\\/c.jpg"}</script>')).toBe('https://x.com/c.jpg');
  expect(image('<p>sem foto</p>')).toBeNull();
});

test.each([
  ['<a ', ''], ['<meta ', ''], ['<title ', ''], ['<a href="x">', ''], ['<a><b ', ''], ['property="og:title" ', '<meta '],
  ['"image":   ', ''], ['unidade', '<a href="'], [' ', '"image":'], [' ', '<meta content='], ['&#', '<title>']
])('reading a page of 200 KB takes a short time (%j after %j)', async (piece, start) => {
  const html = start + piece.repeat(Math.ceil(200_000 / piece.length));
  vi.stubGlobal('fetch', vi.fn(async () => new Response(html, { status: 200 })));
  const began = performance.now();
  await addSiteContacts([{ osmId: 'x', name: 'Donana', latitude: -13, longitude: -38, address: null, phone: null, instagram: null, website: 'http://donana.com.br' }], 30_000);
  expect(performance.now() - began).toBeLessThan(200);
  vi.unstubAllGlobals();
});
