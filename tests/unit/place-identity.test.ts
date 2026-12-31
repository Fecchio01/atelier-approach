import { describe, expect, test } from 'vitest';

import type { ExternalBusiness } from '../../lib/osm';
import { withoutRepeatedPlaces } from '../../lib/research/place-identity';

function place(id: string, name: string, address: string | null, latitude: number | null, longitude: number | null, phone: string | null = null): ExternalBusiness {
  return { osmId: id, name, address, latitude, longitude, phone, website: null, instagram: null, whatsapp: null, source: 'Overture' };
}
const ids = (businesses: ExternalBusiness[]) => businesses.map(({ osmId }) => osmId);

describe('withoutRepeatedPlaces', () => {
  test('keeps one record when the same address is written in two ways', () => {
    expect(ids(withoutRepeatedPlaces([
      place('a', 'Snows Barbearia', 'Av. Lobo Júnior, 1374, Rio de Janeiro, RJ, Brasil', -22.83238628, -43.27965611),
      place('b', 'Snows Barbearia', 'Avenida Lobo Júnior, 1374, Rio de Janeiro, RJ, Brasil', -22.8356995, -43.2770721)
    ]))).toEqual(['a']);
  });

  test('keeps one record when the phone is the same and the places are close', () => {
    expect(ids(withoutRepeatedPlaces([
      place('a', 'Barbearia do Zé', 'Largo do Machado', -22.9310, -43.1780, '+5521900001111'),
      place('b', 'Barbearia do Ze', 'Rua do Catete, 311', -22.9330, -43.1790, '(21) 90000-1111')
    ]))).toEqual(['a']);
  });

  test('keeps the units of a chain, other companies and the same address in another city', () => {
    const units = [
      place('a', 'Club Men Salon', 'Rua Conde de Bonfim, 297 - Lj C, Rio de Janeiro', -22.9234055, -43.23106859, '+552130000001'),
      place('b', 'Club Men Salon', 'Rua Conde de Bonfim, 722C, Rio de Janeiro', -22.93299823, -43.24162211, '+552130000002'),
      place('c', 'Outra Barbearia', 'Rua Conde de Bonfim, 297, Rio de Janeiro', -22.9234055, -43.23106859),
      place('d', 'Club Men Salon', 'Rua Conde de Bonfim, 297, Niterói', -22.88, -43.10),
      place('e', 'Sem Local', null, null, null),
      place('f', 'Sem Local', null, null, null)
    ];
    expect(ids(withoutRepeatedPlaces(units))).toEqual(['a', 'b', 'c', 'd', 'e', 'f']);
  });

  test('also compares with the companies of the earlier pages', () => {
    const earlier = [place('a', 'Snows Barbearia', 'Av. Lobo Júnior, 1374', -22.8323, -43.2796)];
    expect(withoutRepeatedPlaces([place('b', 'Snows Barbearia', 'Avenida Lobo Júnior, 1374', -22.8356, -43.2770)], earlier)).toEqual([]);
  });
});
