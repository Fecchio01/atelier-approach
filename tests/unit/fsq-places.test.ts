import { DuckDBInstance } from '@duckdb/node-api';
import { describe, expect, test } from 'vitest';

import { buildFsqNameQuery, buildFsqNicheQuery, nicheRule, fitsNameKind, normalizeFsqPlace } from '../../lib/fsq-places';

const bahia = { west: -46.7, south: -18.4, east: -37.3, north: -8.5 };

describe('Foursquare name search', () => {
  test('keeps the open units and leaves out closed, flagged, stale, empty and out-of-state rows', async () => {
    const db = await (await DuckDBInstance.create(':memory:')).connect();
    await db.run(`CREATE TABLE places (fsq_place_id VARCHAR, name VARCHAR, address VARCHAR, locality VARCHAR, region VARCHAR, tel VARCHAR, website VARCHAR,
      instagram VARCHAR, latitude DOUBLE, longitude DOUBLE, fsq_category_labels VARCHAR[], country VARCHAR, date_closed VARCHAR, unresolved_flags VARCHAR[], date_refreshed VARCHAR)`);
    const row = (id: string, name: string, over: Record<string, string> = {}) => {
      const value = { address: "'Rua 1'", locality: "'Salvador'", region: "'BA'", latitude: '-12.9', closed: 'NULL', flags: 'NULL', refreshed: "'2026-11-01'", ...over };
      return `('${id}', '${name}', ${value.address}, ${value.locality}, ${value.region}, NULL, NULL, '@donana', ${value.latitude}, -38.5, ['Dining > Restaurant'], 'BR', ${value.closed}, ${value.flags}, ${value.refreshed})`;
    };
    await db.run(`INSERT INTO places VALUES ${[
      row('1', 'Donana Restaurante'),
      row('2', 'Donana', { address: 'NULL', locality: "'Praia do Forte'", region: 'NULL' }),
      row('3', 'Donana fechada', { closed: "'2025-01-01'" }),
      row('4', 'Donana sinalizada', { flags: "['closed']" }),
      row('5', 'Donana antiga', { refreshed: "'2019-01-01'" }),
      row('6', 'Donana sem lugar', { address: 'NULL', locality: 'NULL' }),
      row('7', 'Donana de Pernambuco', { region: "'PE'" }),
      row('8', 'Donna Bella')
    ].join(', ')}`);

    const sql = buildFsqNameQuery({ name: 'Restaurante Donana', bounds: bahia, state: 'BA', now: new Date('2026-12-25') }, 'places');
    const found = (await db.runAndReadAll(sql)).getRowObjectsJS().map((item) => normalizeFsqPlace(item)!);

    expect(found.map((place) => place.osmId).sort()).toEqual(['fsq/1', 'fsq/2']);
    expect(found.find((place) => place.osmId === 'fsq/1')).toMatchObject({ category: 'Restaurante', instagram: 'https://instagram.com/donana', address: 'Rua 1, Salvador, BA' });
  });

  test('a restaurant search drops other kinds of business but keeps uncategorised ones', () => {
    expect(fitsNameKind('restaurante donana', '[Health and Medicine > Pharmacy]')).toBe(false);
    expect(fitsNameKind('Restaurante Donana', '[Dining and Drinking > Restaurant]')).toBe(true);
    expect(fitsNameKind('Restaurante Donana', null)).toBe(true);
    expect(fitsNameKind('donana', '[Health and Medicine > Pharmacy]')).toBe(true);
  });

  test('a niche brings only open places of that kind that can be contacted', async () => {
    const db = await (await DuckDBInstance.create(':memory:')).connect();
    await db.run(`CREATE TABLE places (fsq_place_id VARCHAR, name VARCHAR, address VARCHAR, locality VARCHAR, region VARCHAR, tel VARCHAR, website VARCHAR,
      instagram VARCHAR, latitude DOUBLE, longitude DOUBLE, fsq_category_labels VARCHAR[], country VARCHAR, date_closed VARCHAR, unresolved_flags VARCHAR[], date_refreshed VARCHAR)`);
    const row = (id: string, category: string, tel = "'1'", refreshed = '2026-11-01', closed = 'NULL') =>
      `('${id}', '${id}', 'Rua 1', 'Salvador', 'BA', ${tel}, NULL, NULL, -12.9, -38.5, ['${category}'], 'BR', ${closed}, NULL, '${refreshed}')`;
    await db.run(`INSERT INTO places VALUES ${[
      row('open', 'Dining and Drinking > Restaurant > Brazilian Restaurant'), row('pharmacy', 'Health and Medicine > Pharmacy'),
      row('mute', 'Dining and Drinking > Restaurant', 'NULL'), row('old', 'Dining and Drinking > Restaurant', "'1'", '2025-01-01'),
      row('closed', 'Dining and Drinking > Restaurant', "'1'", '2026-11-01', "'2026-05-05'"), row('barber', 'Business > Barbershop')
    ].join(', ')}`);
    const run = async (niche: string) => (await db.runAndReadAll(buildFsqNicheQuery({ niche, bounds: bahia, state: 'BA', now: new Date('2026-12-26') }, 'places')))
      .getRowObjectsJS().map((item) => item.fsq_place_id);

    expect(await run('Restaurantes')).toEqual(['open']);
    expect(await run('bar')).toEqual([]);
    expect(nicheRule('marcenaria')).toBeNull();

    await db.run(`INSERT INTO places VALUES ${[
      row('burger king', 'Dining and Drinking > Restaurant > Fast Food Restaurant'), row('celular', 'Dining and Drinking > Restaurant', "'(71) 99999-0000'"),
      row('Barraca do Loro', 'Dining and Drinking > Restaurant')
    ].join(', ')}`);
    // A mobile number goes first, and fast food stays out of a restaurant search.
    expect((await run('restaurante'))[0]).toBe('celular');
    expect(await run('restaurante')).not.toContain('burger king');
    await db.run(`INSERT INTO places VALUES ${[
      row('Açaí Vila', 'Dining and Drinking > Restaurant'), row('Bacana Lanchonete', 'Dining and Drinking > Restaurant'),
      row('Restaurante e Lanchonete Sol', 'Dining and Drinking > Restaurant')
    ].join(', ')}`);
    const restaurants = await run('restaurante');
    expect(restaurants).not.toContain('Açaí Vila');
    expect(restaurants).not.toContain('Bacana Lanchonete');
    expect(restaurants).toContain('Restaurante e Lanchonete Sol');
    expect(await run('hamburgueria')).toEqual(['burger king']);
    await db.run(`INSERT INTO places VALUES ${row('mall', 'Dining and Drinking > Restaurant').replace("'Rua 1'", "'Botafogo Praia Shopping'")}, ${row('gelato', 'Dining and Drinking > Dessert Shop').replace("'Rua 1'", "'Avenida Atlantica, 10'")}`);
    expect(await run('barracas de praia')).toEqual(['Barraca do Loro']);
    // A niche without its own categories is found by its words.
    await db.run(`INSERT INTO places VALUES ${row('Marcenaria Sol', 'Business and Professional Services > Construction')}`);
    expect(await run('marcenaria')).toEqual(['Marcenaria Sol']);
  });

  test('escapes what the user types', () => {
    expect(buildFsqNameQuery({ name: "d'ana", bounds: null, state: '' })).not.toContain("'d'ana'");
  });
});
