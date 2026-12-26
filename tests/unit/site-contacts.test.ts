import { afterEach, describe, expect, test, vi } from 'vitest';

import { addSiteContacts } from '../../lib/site-contacts';

const html = `<title>Donana Restaurante</title><a href="https://instagram.com/donanarestaurante/">ig</a>
  <a href="#">Reservas <a href="https://api.whatsapp.com/send?phone=5571982353354">Vilas do Atl&acirc;ntico</a>
  <a href="https://api.whatsapp.com/send?phone=557121323363"><span>Rio Vermelho</span></a>`;
const unit = (name: string, address: string) => ({ osmId: name + address, name, address, phone: null, instagram: null, website: 'http://donana.com.br' });
const reply = (status: number, location?: string) => new Response(status === 200 ? html : null, { status, headers: location ? { location } : {} });

describe('contacts published on the official site', () => {
  afterEach(() => vi.unstubAllGlobals());

  test('follows the site redirect and gives each unit only its own number', async () => {
    const fetch = vi.fn(async (url: string) => url.endsWith('/home') ? reply(200) : reply(302, '/home'));
    vi.stubGlobal('fetch', fetch);
    const [market, praia, other] = await addSiteContacts([
      unit('Donana - Mercado do Rio Vermelho', 'Largo da Mariquita'), unit('Donana', 'Praia do Forte'), unit('Outra Casa', 'Rio Vermelho')
    ], 1_000);

    expect(fetch).toHaveBeenCalledTimes(2);
    expect(market).toMatchObject({ whatsapp: 'https://wa.me/557121323363', instagram: 'https://instagram.com/donanarestaurante/', whatsappSourceUrl: 'http://donana.com.br/home' });
    expect(praia.whatsapp).toBeNull();
    expect(praia.siteWhatsapps?.map((item) => item.label)).toEqual(['Vilas do Atlantico', 'Rio Vermelho']);
    expect(other.instagram).toBeNull();
  });

  test('a unit listed without a site borrows it from the same brand, and is flagged', async () => {
    vi.stubGlobal('fetch', vi.fn(async () => reply(200)));
    const bare = (name: string) => ({ ...unit(name, 'Salvador'), website: null });
    const [, market, shop] = await addSiteContacts([unit('Donana', 'Brotas'), bare('Donana - Mercado do Rio Vermelho'), bare('Sorveteria Donana')], 1_000);

    expect(market).toMatchObject({ website: 'http://donana.com.br', sharedSite: true, whatsapp: 'https://wa.me/557121323363' });
    expect(shop.website).toBeNull();
  });

  test('does not follow a redirect to another host', async () => {
    const fetch = vi.fn(async () => reply(302, 'http://169.254.169.254/latest'));
    vi.stubGlobal('fetch', fetch);
    const [only] = await addSiteContacts([unit('Donana', 'Salvador')], 1_000);

    expect(fetch).toHaveBeenCalledTimes(1);
    expect(only.instagram).toBeNull();
  });
});
