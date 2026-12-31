import { describe, expect, test } from 'vitest';
import { DuckDBInstance } from '@duckdb/node-api';

import { buildDuckDbInstanceConfig, buildOvertureQuery,
  fixBrazilianPhone, buildStacFileQuery, mergeBusinessSources, normalizeOverturePlaces, planOvertureSearchAreas, splitOvertureSearchArea } from '../../lib/overture';
import { searchOvertureBusinesses } from '../../lib/overture-query';

describe('Overture automotive places', () => {
  test('configures DuckDB home and extensions in Vercel writable temporary storage at startup', async () => {
    const instance = await DuckDBInstance.create(':memory:', buildDuckDbInstanceConfig('/tmp/atelier-approach/duckdb'));
    const connection = await instance.connect();

    try {
      const reader = await connection.runAndReadAll(`
        SELECT current_setting('home_directory') AS home_directory,
          current_setting('extension_directory') AS extension_directory
      `);

      expect(reader.getRowObjectsJS()).toEqual([
        {
          home_directory: '/tmp/atelier-approach/duckdb',
          extension_directory: '/tmp/atelier-approach/duckdb/extensions'
        }
      ]);
    } finally {
      connection.closeSync();
      instance.closeSync();
    }
  });

  test('starts a national search around major cities and keeps other areas available', () => {
    const areas = planOvertureSearchAreas({ west: -73.99, south: -33.75, east: -34.79, north: 5.27 }, true);

    expect(areas.length).toBeGreaterThan(1000);
    expect(areas[0]).toMatchObject({ depth: 0 });
    expect(areas[0].west).toBeLessThan(-43.2);
    expect(areas[0].east).toBeGreaterThan(-43.2);
    expect(areas[0].south).toBeLessThan(-22.9);
    expect(areas[0].north).toBeGreaterThan(-22.9);
    expect(areas.some((area) => area.west <= -46.63 && area.east >= -46.63 && area.south <= -23.55 && area.north >= -23.55)).toBe(true);
  });

  test('splits a full search area so subsequent batches can discover additional named businesses', () => {
    const children = splitOvertureSearchArea({ west: -44, south: -23, east: -43, north: -22, depth: 0 });

    expect(children).toHaveLength(4);
    expect(children.every((area) => area.depth === 1)).toBe(true);
    expect(children).toEqual(expect.arrayContaining([
      expect.objectContaining({ west: -44, east: -43.5, south: -23, north: -22.5 }),
      expect.objectContaining({ west: -43.5, east: -43, south: -22.5, north: -22 })
    ]));
  });
  test('uses the STAC spatial index to select only files overlapping the requested area', () => {
    const sql = buildStacFileQuery({ west: -44.5, south: -22.9, east: -43.8, north: -22.1 }, '2026-08-19.0');

    expect(sql).toContain('https://stac.overturemaps.org/2026-08-19.0/collections.parquet');
    expect(sql).toContain("LIKE '%/theme=places/type=place/%'");
    expect(sql).toContain('bbox.xmin <= -43.8');
    expect(sql).toContain('bbox.xmax >= -44.5');
  });

  test('queries selected place files instead of scanning the global wildcard', () => {
    const path = 's3://overturemaps-us-west-2/release/2026-08-19.0/theme=places/type=place/part-00000-test.parquet';
    const sql = buildOvertureQuery({ west: -44.5, south: -22.9, east: -43.8, north: -22.1 }, '2026-08-19.0', [path]);

    expect(sql).toContain(path);
    expect(sql).not.toContain('type=place/*');
    expect(sql).not.toContain("coalesce(array_to_string(taxonomy.hierarchy, ' '), '')");
    expect(sql).toContain('ST_X(geometry) AS longitude');
    expect(sql).toContain('ST_Y(geometry) AS latitude');
    expect(sql).not.toContain('bbox.ymin AS latitude');
    expect(sql).not.toContain('bbox.xmin AS longitude');
    expect(() => buildOvertureQuery({ west: -44.5, south: -22.9, east: -43.8, north: -22.1 }, '2026-08-19.0', ['s3://elsewhere/file.parquet'])).toThrow('arquivos Overture inválidos');
  });

  test('queries the requested niche and does not fall back to automotive categories', () => {
    const path = 's3://overturemaps-us-west-2/release/2026-08-19.0/theme=places/type=place/part-00000-test.parquet';
    const sql = buildOvertureQuery(
      { west: -44.5, south: -22.9, east: -43.8, north: -22.1 },
      '2026-08-19.0',
      [path],
      { niche: 'barbearia' }
    );

    expect(sql).toContain('barber');
    expect(sql).toContain('barbearia');
    expect(sql).not.toContain('auto_detailing');
  });

  test('name lookup overrides niche matching and searches names across categories', () => {
    const path = 's3://overturemaps-us-west-2/release/2026-08-19.0/theme=places/type=place/part-00000-test.parquet';
    const sql = buildOvertureQuery(
      { west: -44.5, south: -22.9, east: -43.8, north: -22.1 },
      '2026-08-19.0',
      [path],
      { niche: 'estética automotiva', businessName: 'Barbearia do João' }
    );

    expect(sql).toContain('barbearia do joao');
    expect(sql).not.toContain('auto_detailing');
    expect(sql).not.toContain('barber_shop');
  });

  test('normalizes hyphens in names in the provider query', () => {
    const path = 's3://overturemaps-us-west-2/release/2026-08-19.0/theme=places/type=place/part-00000-test.parquet';
    const sql = buildOvertureQuery(
      { west: -44.5, south: -22.9, east: -43.8, north: -22.1 },
      '2026-08-19.0',
      [path],
      { niche: '', businessName: 'Auto-Prime' }
    );

    expect(sql).toContain("regexp_replace(replace(replace(translate(lower(concat_ws(' ', coalesce(names.primary, ''), coalesce(brand.names.primary, '')))");
    expect(sql).toContain("contains(regexp_replace(");
    expect(sql).toContain("'auto prime'");
  });

  test('escapes quotes in a user-supplied niche before building the query', () => {
    const path = 's3://overturemaps-us-west-2/release/2026-08-19.0/theme=places/type=place/part-00000-test.parquet';
    const sql = buildOvertureQuery(
      { west: -44.5, south: -22.9, east: -43.8, north: -22.1 },
      '2026-08-19.0',
      [path],
      { niche: "barbearia d'João" }
    );

    expect(sql).toContain("barbearia d''joao");
    expect(sql).not.toContain("d'joao");
  });

  test('normalizes a named automotive business and its contact channels', () => {
    const businesses = normalizeOverturePlaces([{
      id: 'gers-123',
      name: 'Brilho Premium',
      category: 'auto_detailing',
      address: 'Rua das Flores, 10, Centro',
      phone: '+55 24 3333-4444',
      website: 'https://brilhopremium.example',
      socials: 'https://instagram.com/brilhopremium',
      latitude: -22.5,
      longitude: -44.07,
      operating_status: 'open',
      confidence: 0.92
    }]);

    expect(businesses).toEqual([expect.objectContaining({
      osmId: 'overture/gers-123',
      name: 'Brilho Premium',
      category: 'auto_detailing',
      address: 'Rua das Flores, 10, Centro',
      phone: '+55 24 3333-4444',
      website: 'https://brilhopremium.example',
      instagram: 'https://instagram.com/brilhopremium',
      latitude: -22.5,
      longitude: -44.07,
      source: 'Overture'
    })]);
  });

  test('drops category-only records while keeping a specifically named business in that category', () => {
    const businesses = normalizeOverturePlaces([
      { id: 'generic-cafe', name: 'Cafeteria', category: 'cafe' },
      { id: 'named-cafe', name: 'Cafeteria do Abençoado', category: 'cafe' }
    ], { niche: '', businessName: 'Cafeteria' });

    expect(businesses.map(({ name }) => name)).toEqual(['Cafeteria do Abençoado']);
  });

  test('classifies social and WhatsApp URLs instead of exposing them as websites', () => {
    const businesses = normalizeOverturePlaces([{
      id: 'social-1', name: 'Oficina Central', category: 'automotive_repair',
      website: 'https://instagram.com/oficinacentral',
      socials: 'https://wa.me/5521999999999 https://instagram.com/oficinacentral',
      latitude: -22.9, longitude: -43.2
    }]);

    expect(businesses[0]).toMatchObject({
      website: null,
      instagram: 'https://instagram.com/oficinacentral',
      whatsapp: 'https://wa.me/5521999999999'
    });
  });

  test('rejects punctuation-only category labels and names that merely repeat the provider category', () => {
    const businesses = normalizeOverturePlaces([
      { id: 'punctuation', name: 'Cafeteria!', category: 'cafe' },
      { id: 'category', name: 'Coffee Roaster', category: 'coffee_roaster' },
      { id: 'brand', name: 'Cafeteria da Praça', category: 'cafe', phone: null }
    ], { niche: '', businessName: 'c' });

    expect(businesses.map(({ name, phone }) => ({ name, phone }))).toEqual([
      { name: 'Cafeteria da Praça', phone: null }
    ]);
  });

  test('uses an explicit brand when the provider primary name is only a category label', () => {
    const businesses = normalizeOverturePlaces([
      { id: 'branded', name: 'Cafeteria', brand_name: 'Café Aurora', category: 'cafe', phone: null }
    ], { niche: 'cafeteria' });

    expect(businesses).toEqual([expect.objectContaining({ name: 'Café Aurora', phone: null })]);
  });

  test('does not treat a hospital as a café just because its name includes the niche', () => {
    const businesses = normalizeOverturePlaces([
      { id: 'hospital', name: 'Hospital Cafeteria Esperança', category: 'hospital' },
      { id: 'cafe', name: 'Cafeteria do Hospital', category: 'cafe' },
      { id: 'broad', name: 'Cafeteria Aurora', category: 'business' }
    ], { niche: 'cafeteria' });

    expect(businesses.map(({ name }) => name)).toEqual(['Cafeteria do Hospital', 'Cafeteria Aurora']);
  });

  test('keeps city and region in the address used for identifying the business', () => {
    const businesses = normalizeOverturePlaces([{
      id: 'address-1', name: 'Oficina Central', category: 'automotive_repair',
      address: 'Rua das Flores, 10', locality: 'Rio de Janeiro', region: 'RJ', country: 'BR',
      latitude: -22.9, longitude: -43.2
    }]);

    expect(businesses[0].address).toBe('Rua das Flores, 10, Rio de Janeiro, RJ, Brasil');
  });

  test('shows the state as RJ when the base publishes BR-RJ', () => {
    const address = (street: string, locality: string, region: string) => normalizeOverturePlaces([{
      id: 'address-2', name: 'Oficina Central', category: 'automotive_repair', address: street, locality, region, country: 'BR'
    }])[0].address;

    expect(address('Rua das Flores, 10', 'Rio de Janeiro', 'BR-RJ')).toBe('Rua das Flores, 10, Rio de Janeiro, RJ, Brasil');
    // The letters of the state inside another word do not count as the state.
    expect(address('Avenida Central, 10', 'Maceió', 'BR-AL')).toBe('Avenida Central, 10, Maceió, AL, Brasil');
    expect(address('Rua A, 10 - Centro, Maceió - AL', 'Maceió', 'BR-AL')).toBe('Rua A, 10 - Centro, Maceió - AL, Brasil');
  });

  test('keeps the full provider taxonomy so the API can revalidate the selected niche', () => {
    const businesses = normalizeOverturePlaces([
      { id: 'taxonomy-1', name: 'Studio João', category: 'hair_care', category_hierarchy: 'services barber shop' }
    ], { niche: 'barbearia' });

    expect(businesses[0]).toMatchObject({
      name: 'Studio João',
      category: 'hair_care',
      categoryHierarchy: 'services barber shop'
    });
  });

  test('keeps only automotive aesthetics, repair workshops and car washes', () => {
    const businesses = normalizeOverturePlaces([
      { id: 'repair', name: 'Oficina do Vale', category: 'automotive_repair', latitude: -22.5, longitude: -44.07 },
      { id: 'wash', name: 'Lava Jato do Centro', category: 'car_wash', latitude: -22.5, longitude: -44.07 },
      { id: 'detailing', name: 'Brilho Auto Detail', category: 'auto_detailing', latitude: -22.5, longitude: -44.07 },
      { id: 'parts', name: 'Auto Peças Central', category: 'auto_parts', latitude: -22.5, longitude: -44.07 },
      { id: 'generic-auto', name: 'Produtos Automotivos do Rio', category: 'automotive', latitude: -22.5, longitude: -44.07 },
      { id: 'tire', name: 'Pneus Central', category: 'tire_shop', latitude: -22.5, longitude: -44.07 },
      { id: 'cafe', name: 'Café Central', category: 'cafe', latitude: -22.5, longitude: -44.07 },
      { id: 'wine', name: 'Oficina do Vinho', category: 'winery', latitude: -22.5, longitude: -44.07 },
      { id: 'music', name: 'Oficina de Música BST', category: 'music_production', latitude: -22.5, longitude: -44.07 },
      { id: 'beauty', name: 'Espaço de Estética Andreya Gomes', category: 'beauty_salon', latitude: -22.5, longitude: -44.07 },
      { id: 'retirement', name: 'Amor em Foco - Casa de Repouso', category: 'retirement_home', latitude: -22.5, longitude: -44.07 },
      { id: 'retirement-tire', name: 'Residencial Cantinho dos Avós', category: 'retirement_home', latitude: -22.5, longitude: -44.07 },
      { id: 'insurance', name: '100 Agenda Corretora de Seguros', category: 'automotive_repair', latitude: -22.5, longitude: -44.07 },
      { id: 'detran', name: 'Detran/Rj', category: 'automotive_repair', latitude: -22.5, longitude: -44.07 },
      { id: 'protection', name: 'By Motors Proteção Veicular RJ', category: 'automotive_repair', latitude: -22.5, longitude: -44.07 },
      { id: 'closed', name: 'Oficina Encerrada', category: 'auto_repair', operating_status: 'permanently_closed', latitude: -22.5, longitude: -44.07 }
    ]);

    expect(businesses.map((business) => business.osmId)).toEqual([
      'overture/repair', 'overture/wash', 'overture/detailing'
    ]);
  });

  test('keeps only businesses matching the requested niche', () => {
    const businesses = normalizeOverturePlaces([
      { id: 'barber', name: 'Barbearia do Bairro', category: 'barber_shop' },
      { id: 'repair', name: 'Oficina do Bairro', category: 'automotive_repair' }
    ], { niche: 'barbearia' });

    expect(businesses.map((business) => business.name)).toEqual(['Barbearia do Bairro']);
  });

  test('avoids broad taxonomy aliases that return unrelated businesses', () => {
    const salons = normalizeOverturePlaces([
      { id: 'salon', name: 'Studio Beauty', category: 'beauty_salon' },
      { id: 'venue', name: 'Salão de Festas Beauty', category: 'event_venue' }
    ], { niche: 'salão de beleza' });
    const gyms = normalizeOverturePlaces([
      { id: 'gym', name: 'Academia Fitness', category: 'fitness_center' },
      { id: 'store', name: 'Loja Fitness', category: 'sporting_goods_store' },
      { id: 'supplement', name: 'Fitness Suplementos', category: 'vitamin_supplement_store' }
    ], { niche: 'academia' });
    const petStores = normalizeOverturePlaces([
      { id: 'pet', name: 'Pet Shop Central', category: 'pet_store' },
      { id: 'carpet', name: 'Carpet Shop Central', category: 'carpet_store' }
    ], { niche: 'pet shop' });

    expect(salons.map((business) => business.osmId)).toEqual(['overture/salon']);
    expect(gyms.map((business) => business.osmId)).toEqual(['overture/gym']);
    expect(petStores.map((business) => business.osmId)).toEqual(['overture/pet']);
  });

  test('uses word boundaries for arbitrary niche SQL matching', () => {
    const path = 's3://overturemaps-us-west-2/release/2026-08-19.0/theme=places/type=place/part-00000-test.parquet';
    const sql = buildOvertureQuery(
      { west: -44.5, south: -22.9, east: -43.8, north: -22.1 },
      '2026-08-19.0',
      [path],
      { niche: 'pet shop' }
    );

    expect(sql).toContain("(^|[^a-z0-9])pet shop([^a-z0-9]|$)");
  });

  test('finds a business by name regardless of the selected niche or category', () => {
    const businesses = normalizeOverturePlaces([
      { id: 'named', name: 'Barbearia do João', category: 'barber_shop' },
      { id: 'other', name: 'Barbearia Central', category: 'barber_shop' }
    ], { niche: 'estética automotiva', businessName: 'do joao' });

    expect(businesses.map((business) => business.name)).toEqual(['Barbearia do João']);
  });

  test('does not return a place without a verifiable trade name', () => {
    const businesses = normalizeOverturePlaces([
      { id: 'unnamed', name: null, category: 'auto_repair', latitude: -22.5, longitude: -44.07 }
    ]);

    expect(businesses).toEqual([]);
  });

  test('merges the same named place across sources and preserves Overture-only businesses', () => {
    const merged = mergeBusinessSources([
      { osmId: 'node/1', name: 'Brilho Premium', phone: null, website: null, instagram: null, latitude: -22.5, longitude: -44.07, source: 'OpenStreetMap' }
    ], [
      { osmId: 'overture/1', name: 'Brilho Premium', phone: '+5524999999999', website: null, instagram: null, latitude: -22.50001, longitude: -44.07001, source: 'Overture' },
      { osmId: 'overture/2', name: 'Oficina do Vale', phone: null, website: null, instagram: null, latitude: -22.51, longitude: -44.08, source: 'Overture' }
    ]);

    expect(merged).toHaveLength(2);
    expect(merged[0]).toMatchObject({ osmId: 'node/1', phone: '+5524999999999', source: 'OpenStreetMap + Overture' });
    expect(merged[1]).toMatchObject({ osmId: 'overture/2', name: 'Oficina do Vale', source: 'Overture' });
  });

  test('uses a nearby Overture trade name to enrich an unnamed OSM record without changing its CRM id', () => {
    const merged = mergeBusinessSources([
      { osmId: 'way/1112521130', name: 'Nome comercial não informado', phone: null, website: null, instagram: null, latitude: -22.5010482, longitude: -44.0736817, category: 'Oficina mecânica', source: 'OpenStreetMap' }
    ], [
      { osmId: 'overture/gers-123', name: 'Auto Brilho Volta Redonda', phone: '+5524999999999', website: null, instagram: null, latitude: -22.50105, longitude: -44.07368, category: 'auto_repair', source: 'Overture' }
    ]);

    expect(merged).toHaveLength(1);
    expect(merged[0]).toMatchObject({
      osmId: 'way/1112521130',
      name: 'Auto Brilho Volta Redonda',
      phone: '+5524999999999',
      source: 'OpenStreetMap + Overture'
    });
  });

  test.each(['hospital', null, 'business'])('does not assign a nearby café identity without corroborating category (%s)', (category) => {
    const merged = mergeBusinessSources([
      { osmId: 'way/hospital', name: 'Nome comercial não informado', phone: null, website: null, instagram: null, latitude: -22.5010482, longitude: -44.0736817, category, source: 'OpenStreetMap' }
    ], [
      { osmId: 'overture/cafe', name: 'Café Aurora', phone: '+5524999999999', website: null, instagram: null, latitude: -22.50105, longitude: -44.07368, category: 'cafe', source: 'Overture' }
    ]);

    expect(merged).toEqual([
      expect.objectContaining({ osmId: 'way/hospital', name: 'Nome comercial não informado', phone: null }),
      expect.objectContaining({ osmId: 'overture/cafe', name: 'Café Aurora', phone: '+5524999999999' })
    ]);
  });

  test.skipIf(process.env.RUN_OVERTURE_LIVE !== '1')('queries real Overture places around the shared Volta Redonda map location', async () => {
    const businesses = await searchOvertureBusinesses({ west: -44.1, south: -22.55, east: -44, north: -22.45 });

    expect(businesses.length).toBeGreaterThan(0);
    expect(businesses.some((business) => /car clean/i.test(business.name))).toBe(true);
    expect(businesses.every((business) => business.name !== 'Nome comercial não informado')).toBe(true);
    expect(businesses.every((business) => Number.isFinite(business.latitude) && Number.isFinite(business.longitude))).toBe(true);
  }, 90_000);

  test.skipIf(process.env.RUN_OVERTURE_LIVE !== '1')('returns named places with valid coordinates across Brazil', async () => {
    const businesses = await searchOvertureBusinesses({ west: -73.99, south: -33.75, east: -34.79, north: 5.27 });

    expect(businesses.length).toBeGreaterThan(0);
    expect(businesses.every((business) => business.source === 'Overture')).toBe(true);
    expect(businesses.every((business) => business.name !== 'Nome comercial não informado')).toBe(true);
    expect(businesses.every((business) => Number.isFinite(business.latitude) && Number.isFinite(business.longitude))).toBe(true);
  }, 120_000);

  test.skipIf(process.env.RUN_OVERTURE_LIVE !== '1')('returns named businesses from a Rio de Janeiro city tile', async () => {
    const businesses = await searchOvertureBusinesses({ west: -44, south: -23, east: -43, north: -22 });

    expect(businesses.length).toBeGreaterThan(5);
    expect(businesses.every((business) => business.source === 'Overture')).toBe(true);
  }, 90_000);

  test.skipIf(process.env.RUN_OVERTURE_LIVE !== '1')('finds barbershops for a Portuguese niche query in São Paulo', async () => {
    const businesses = await searchOvertureBusinesses(
      { west: -46.68, south: -23.58, east: -46.60, north: -23.50 },
      { niche: 'barbearia' }
    );

    expect(businesses.length).toBeGreaterThan(0);
    expect(businesses.every(({ category, categoryHierarchy, name }) =>
      /barber|barbearia|barber shop/i.test(`${category ?? ''} ${categoryHierarchy ?? ''} ${name}`)
    )).toBe(true);
  }, 90_000);
});

describe('Overture result quality', () => {
  const bounds = { west: -51.3, south: -30.2, east: -51, north: -29.95 };
  const release = '2026-11-18.0';
  const file = `s3://overturemaps-us-west-2/release/${release}/theme=places/type=place/part-0.parquet`;

  test('drops low-confidence places in SQL, with a default of 0.7', () => {
    const sql = buildOvertureQuery(bounds, release, [file], { niche: 'barbearia' });
    expect(sql).toContain('coalesce(confidence, 0) >= 0.7');
    expect(sql).toContain('ORDER BY coalesce(confidence, 0) DESC');
  });

  test('adds the missing 55 to Brazilian numbers listed with only DDD', () => {
    expect(fixBrazilianPhone('+51980283963', 'BR')).toBe('+5551980283963');
    expect(fixBrazilianPhone('+555132591163', 'BR')).toBe('+555132591163');
    expect(fixBrazilianPhone('+51980283963', 'PE')).toBe('+51980283963');
  });

  test('lets the confidence floor be tuned through OVERTURE_MIN_CONFIDENCE', () => {
    process.env.OVERTURE_MIN_CONFIDENCE = '0.85';
    try {
      expect(buildOvertureQuery(bounds, release, [file], { niche: 'barbearia' })).toContain('coalesce(confidence, 0) >= 0.85');
    } finally {
      delete process.env.OVERTURE_MIN_CONFIDENCE;
    }
  });

  test('a niche word in the name does not override a specific, different category', () => {
    const rows = [
      { id: 'a', name: 'Restaurante Vista Mar', category: 'hotel', category_hierarchy: 'accommodation hotel' },
      { id: 'b', name: 'Cantina Bella', category: 'italian_restaurant', category_hierarchy: 'eat_and_drink restaurant italian_restaurant' },
      { id: 'c', name: 'Restaurante Sem Categoria', category: null, category_hierarchy: null }
    ];
    expect(normalizeOverturePlaces(rows, { niche: 'restaurante' }).map((business) => business.name))
      .toEqual(['Cantina Bella', 'Restaurante Sem Categoria']);
  });

  test('clothing searches exclude shoe, jewelry and luggage stores', () => {
    const rows = [
      { id: 'shoe', name: 'Sapão Pneus', category: 'shoe_store', category_hierarchy: 'shopping fashion_and_apparel_store shoe_store' },
      { id: 'jewel', name: 'Joias Real', category: 'jewelry_store', category_hierarchy: 'shopping fashion_and_apparel_store jewelry_store' },
      { id: 'cloth', name: 'First Class', category: 'womens_clothing_store', category_hierarchy: 'shopping fashion_and_apparel_store womens_clothing_store' }
    ];
    expect(normalizeOverturePlaces(rows, { niche: 'loja de roupa' }).map((business) => business.name)).toEqual(['First Class']);
  });
});

describe('Overture search by company name', () => {
  const rows = [
    { id: '1', name: 'Odontologia Riachuelo', category: 'dentist', category_hierarchy: 'health_and_medical dentist' },
    { id: '2', name: 'Lojas Riachuelo Bourbon', category: 'clothing_store', category_hierarchy: 'shopping clothing_store' },
    { id: '3', name: 'Riachuelo', category: 'clothing_store', category_hierarchy: 'shopping clothing_store' },
    { id: '4', name: 'Cavalera', category: 'clothing_store', category_hierarchy: 'shopping clothing_store' }
  ];

  test('puts the closest name first', () => {
    expect(normalizeOverturePlaces(rows, { niche: '', businessName: 'riachuelo' }).map((business) => business.name))
      .toEqual(['Riachuelo', 'Odontologia Riachuelo', 'Lojas Riachuelo Bourbon']);
  });

  test('tolerates a typo and word order like a search box', () => {
    expect(normalizeOverturePlaces(rows, { niche: '', businessName: 'cavalra' }).map((business) => business.name)).toEqual(['Cavalera']);
    expect(normalizeOverturePlaces(rows, { niche: '', businessName: 'bourbon riachuelo' }).map((business) => business.name))
      .toEqual(['Lojas Riachuelo Bourbon']);
  });

  test('never swaps a short name for a similar one', () => {
    const similar = [
      { id: '5', name: 'Donna Bella', category: 'clothing_store', category_hierarchy: 'shopping clothing_store' },
      { id: '6', name: 'Pizzaria Donna', category: 'restaurant', category_hierarchy: 'eat_and_drink restaurant' },
      { id: '7', name: 'Restaurante Donana', category: 'restaurant', category_hierarchy: 'eat_and_drink restaurant' }
    ];
    expect(normalizeOverturePlaces(similar, { niche: '', businessName: 'donana' }).map((business) => business.name))
      .toEqual(['Restaurante Donana']);
  });

  test('finds the other units even when their name omits the kind of place', () => {
    const units = [
      { id: '8', name: 'Donana Vilas', category: 'restaurant', category_hierarchy: 'eat_and_drink restaurant' },
      { id: '9', name: 'Restaurante da Praia', category: 'restaurant', category_hierarchy: 'eat_and_drink restaurant' }
    ];
    expect(normalizeOverturePlaces(units, { niche: '', businessName: 'restaurante donana' }).map((business) => business.name))
      .toEqual(['Donana Vilas']);
  });

  test('does not apply the confidence floor to a company searched by name', () => {
    const sql = buildOvertureQuery({ west: -51.3, south: -30.2, east: -51, north: -29.95 }, '2026-11-18.0',
      ['s3://overturemaps-us-west-2/release/2026-11-18.0/theme=places/type=place/part-0.parquet'], { niche: '', businessName: 'cavalra' });
    expect(sql).not.toContain('coalesce(confidence, 0) >=');
    expect(sql).toContain('levenshtein(word,');
  });
});
