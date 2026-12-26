import { DuckDBConnection, DuckDBInstance } from '@duckdb/node-api';
import { mkdir } from 'node:fs/promises';

import type { ExternalBusiness, SearchBounds } from './osm';
import { buildDuckDbInstanceConfig } from './overture';
import { normalizeSearchTerm } from './research/niche-terms';

// Foursquare Open Source Places, read straight from its catalog: no charge and no quota per search.
const CATALOG = 'https://catalog.h3-hub.foursquare.com/iceberg';
export const FSQ_TABLE = 'places.datasets.places_os';
const MAX_RESULTS = 100;
// Records nobody has confirmed for this long are usually places that are gone.
const STALE_AFTER_MONTHS = 24;
const STATE_ALIASES: Record<string, string> = { BA: 'BAHIA' };

export function isFsqEnabled() {
  return Boolean(process.env.FSQ_PLACES_TOKEN?.trim());
}

const literal = (value: string) => `'${value.replaceAll("'", "''")}'`;

const COLUMNS = `fsq_place_id, name, address, locality, region, tel, website, instagram,
      latitude, longitude, CAST(fsq_category_labels AS VARCHAR) AS category`;

// Brazil, inside the area and state asked for, not closed, not flagged and confirmed recently.
function openPlaces(bounds: SearchBounds | null, state: string, staleAfterMonths: number, now?: Date) {
  const staleBefore = new Date(now ?? Date.now());
  staleBefore.setMonth(staleBefore.getMonth() - staleAfterMonths);
  return `country = 'BR'
      ${bounds ? `AND latitude BETWEEN ${Number(bounds.south)} AND ${Number(bounds.north)} AND longitude BETWEEN ${Number(bounds.west)} AND ${Number(bounds.east)}` : ''}
      ${state ? `AND (region IS NULL OR upper(region) IN (${[state, STATE_ALIASES[state] ?? state].map(literal).join(', ')}))` : ''}
      AND date_closed IS NULL
      AND NOT coalesce(list_has_any(unresolved_flags, ['closed', 'doesnt_exist', 'delete']), false)
      AND (date_refreshed IS NULL OR CAST(date_refreshed AS VARCHAR) >= ${literal(staleBefore.toISOString().slice(0, 10))})`;
}

export function buildFsqNameQuery(input: { name: string; bounds: SearchBounds | null; state: string; now?: Date }, table = FSQ_TABLE) {
  const words = normalizeSearchTerm(input.name).split(' ').filter(Boolean);
  // "Restaurante Donana" must also find a unit listed only as "Donana".
  const distinctive = words.filter((word) => !['restaurante', 'bar', 'lanchonete', 'loja', 'lojas', 'empresa', 'de', 'da', 'do'].includes(word));
  const conditions = (distinctive.length ? distinctive : words)
    // Long words are matched by their start so the caller can still forgive a typo at the end.
    .map((word) => `contains(lower(strip_accents(name)), ${literal(word.length >= 7 ? word.slice(0, 5) : word)})`);

  return `
    SELECT ${COLUMNS}
    FROM ${table}
    WHERE ${openPlaces(input.bounds, input.state, STALE_AFTER_MONTHS, input.now)}
      AND ${conditions.length ? conditions.join(' AND ') : 'false'}
      AND (address IS NOT NULL OR locality IS NOT NULL)
    LIMIT ${MAX_RESULTS}`;
}

// Someone looking for "restaurante X" must not get a pharmacy or a hostel with the same name.
export function fitsNameKind(name: string, categoryLabels: unknown) {
  const asksForFood = /\b(restaurante|bar|lanchonete|pizzaria|cafeteria|padaria|sorveteria)\b/.test(normalizeSearchTerm(name));
  // A record without a category may still be the restaurant, so it stays.
  return !asksForFood || typeof categoryLabels !== 'string' || !categoryLabels.trim() || categoryLabels.includes('Dining and Drinking');
}

// The most common Foursquare labels in Portuguese; anything else is shown as published.
const CATEGORY_NAMES: Record<string, string> = {
  'Restaurant': 'Restaurante', 'Brazilian Restaurant': 'Restaurante brasileiro', 'Baiano Restaurant': 'Restaurante baiano',
  'Northeastern Brazilian Restaurant': 'Restaurante nordestino', 'Seafood Restaurant': 'Restaurante de frutos do mar',
  'Italian Restaurant': 'Restaurante italiano', 'Japanese Restaurant': 'Restaurante japonês', 'BBQ Joint': 'Churrascaria',
  'Churrascaria': 'Churrascaria', 'Pizzeria': 'Pizzaria', 'Burger Joint': 'Hamburgueria', 'Snack Place': 'Lanchonete',
  'Café': 'Cafeteria', 'Coffee Shop': 'Cafeteria', 'Bakery': 'Padaria', 'Ice Cream Parlor': 'Sorveteria', 'Bar': 'Bar',
  'Pharmacy': 'Farmácia', 'Drugstore': 'Farmácia', 'Hostel': 'Hospedagem', 'Hotel': 'Hotel', 'Clothing Store': 'Loja de roupas',
  'Beauty Salon': 'Salão de beleza', 'Barbershop': 'Barbearia', 'Gym and Studio': 'Academia', 'Supermarket': 'Supermercado',
  'Dentist': 'Dentista', 'Pet Supplies Store': 'Pet shop', 'Automotive Repair Shop': 'Oficina mecânica'
};

// Niches and the Foursquare category names that answer them. A niche outside this list goes to Google Maps.
const NICHES: Array<[RegExp, string]> = [
  [/\b(restaurantes?|comida)\b/, 'Restaurant|Churrascaria|BBQ Joint|Pizzeria|Steakhouse'],
  [/\bpizzarias?\b/, 'Pizzeria'], [/\bhamburguer(ia)?s?\b/, 'Burger Joint'], [/\b(bar|bares)\b/, 'Bar|Pub|Brewery'],
  [/\b(lanchonetes?|lanches)\b/, 'Snack Place|Burger Joint|Sandwich'], [/\b(cafeterias?|cafes?)\b/, 'Café|Coffee Shop'],
  [/\b(padarias?|confeitarias?)\b/, 'Bakery'], [/\bsorveterias?\b/, 'Ice Cream'], [/\bacademias?\b/, 'Gym|Fitness'],
  [/\bbarbearias?\b/, 'Barbershop'], [/\b(salao|saloes)\b/, 'Hair Salon|Beauty|Nail Salon'], [/\bfarmacias?\b/, 'Pharmacy|Drugstore'],
  [/\b(dentistas?|odontologi\w*)\b/, 'Dentist'], [/\b(oficinas?|mecanicas?)\b/, 'Automotive Repair'], [/\bpet ?shops?\b/, 'Pet Supplies|Pet Service'],
  [/\b(hotel|hoteis|pousadas?)\b/, 'Hotel|Inn|Bed and Breakfast'], [/\b(roupas?|boutiques?)\b/, 'Clothing|Boutique'],
  [/\b(mercados?|supermercados?|mercearias?)\b/, 'Grocery|Supermarket']
];
// A prospect has to be alive: a listing nobody touched in a year is left out of a niche search.
const NICHE_STALE_AFTER_MONTHS = 12;
const MAX_NICHE_RESULTS = 90;

export function nicheCategories(niche: string) {
  const normalized = normalizeSearchTerm(niche);
  return NICHES.find(([pattern]) => pattern.test(normalized))?.[1] ?? null;
}

export function buildFsqNicheQuery(input: { categories: string; bounds: SearchBounds; state: string; now?: Date }, table = FSQ_TABLE) {
  return `
    SELECT ${COLUMNS}
    FROM ${table}
    WHERE ${openPlaces(input.bounds, input.state, NICHE_STALE_AFTER_MONTHS, input.now)}
      AND regexp_matches(CAST(fsq_category_labels AS VARCHAR), ${literal(`\\b(${input.categories})\\b`)})
      AND address IS NOT NULL
      AND (tel IS NOT NULL OR website IS NOT NULL OR instagram IS NOT NULL)
    ORDER BY CAST(website IS NOT NULL AS INTEGER) + CAST(instagram IS NOT NULL AS INTEGER) + CAST(tel IS NOT NULL AS INTEGER) DESC,
      CAST(date_refreshed AS VARCHAR) DESC
    LIMIT ${MAX_NICHE_RESULTS}`;
}

export function normalizeFsqPlace(row: Record<string, unknown>): ExternalBusiness | null {
  const text = (value: unknown) => typeof value === 'string' && value.trim() ? value.trim() : null;
  const id = text(row.fsq_place_id);
  const name = text(row.name);
  if (!id || !name) return null;
  const instagram = text(row.instagram)?.replace(/^@/, '') ?? null;
  const region = text(row.region);
  // Labels look like "[Dining and Drinking > Restaurant]": the last step is the useful one.
  const category = text(row.category)?.replace(/[[\]']/g, '').split(',')[0].split('>').pop()?.trim() || null;
  return {
    osmId: `fsq/${id}`,
    name,
    phone: text(row.tel),
    website: text(row.website),
    instagram: instagram ? (instagram.startsWith('http') ? instagram : `https://instagram.com/${instagram}`) : null,
    whatsapp: null,
    address: [text(row.address), text(row.locality), region].filter(Boolean).join(', ') || null,
    category: category ? CATEGORY_NAMES[category] ?? category : null,
    latitude: typeof row.latitude === 'number' ? row.latitude : null,
    longitude: typeof row.longitude === 'number' ? row.longitude : null,
    source: 'Foursquare'
  };
}

let connectionPromise: Promise<DuckDBConnection> | null = null;

async function connect() {
  const config = buildDuckDbInstanceConfig();
  await mkdir(config.extension_directory, { recursive: true });
  const connection = await (await DuckDBInstance.create(':memory:', config)).connect();
  await connection.run('INSTALL httpfs; LOAD httpfs; INSTALL iceberg; LOAD iceberg;');
  await connection.run(`CREATE SECRET fsq (TYPE ICEBERG, TOKEN ${literal(process.env.FSQ_PLACES_TOKEN!.trim())})`);
  await connection.run(`ATTACH 'places' AS places (TYPE iceberg, SECRET fsq, ENDPOINT '${CATALOG}')`);
  return connection;
}

async function runFsqQuery(sql: string, timeoutMs: number) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let connection: DuckDBConnection | undefined;
  const query = async () => {
    connectionPromise ??= connect();
    connection = await connectionPromise;
    return (await connection.runAndReadAll(sql)).getRowObjectsJS();
  };
  try {
    return await Promise.race([query(), new Promise<never>((_, reject) => {
      timer = setTimeout(() => { connection?.interrupt(); reject(new Error('A consulta Foursquare excedeu o tempo limite.')); }, timeoutMs);
    })]);
  } catch (error) {
    // A broken attach or an expired token must not stay cached in a warm instance.
    connectionPromise = null;
    throw error;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

const toPlaces = (rows: Array<Record<string, unknown>>) => rows.map(normalizeFsqPlace).filter((place): place is ExternalBusiness => place !== null);

export async function searchFsqByName(input: { name: string; bounds: SearchBounds | null; state: string }, timeoutMs: number) {
  const rows = await runFsqQuery(buildFsqNameQuery(input), timeoutMs);
  return toPlaces(rows.filter((row) => fitsNameKind(input.name, row.category)));
}

export async function searchFsqByNiche(input: { categories: string; bounds: SearchBounds; state: string }, timeoutMs: number) {
  return toPlaces(await runFsqQuery(buildFsqNicheQuery(input), timeoutMs));
}
