import { cleanSearchTerms, localNicheTerms } from '@/lib/research/niche-terms';
import { DuckDBConnection, DuckDBInstance } from '@duckdb/node-api';
import { mkdir } from 'node:fs/promises';

import type { ExternalBusiness, SearchBounds } from './osm';
import { buildDuckDbInstanceConfig } from './overture';
import { insideCity } from './research/city-outline';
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

// Niches and the Foursquare records that answer them. A niche outside this list goes to Google Maps.
type NicheRule = { pattern: RegExp; categories: string; exclude?: string; notNamed?: string; also?: string };
const labels = (names: string) => `regexp_matches(CAST(fsq_category_labels AS VARCHAR), ${literal(`\\b(${names})\\b`)})`;
const mentions = (column: 'name' | 'address', words: string) => `regexp_matches(lower(strip_accents(${column})), ${literal(`\\b(${words})`)})`;

const NICHES: NicheRule[] = [
  // Beach stalls are mostly listed as ordinary food places, so the name and the seafront address count.
  { pattern: /\b(barracas?|quiosques?|cabanas?|beach club)\b|\bde praia\b/, categories: 'Beach Bar',
    // "Praia Shopping" and a mall's ice cream counter are not on the beach.
    also: `(${labels('Dining and Drinking')} AND NOT ${labels('Dessert Shop|Ice Cream|Acai House|Fast Food|Taco')} AND NOT contains(lower(address), 'shopping') AND (${mentions('name', 'barraca|quiosque|cabana|beach')} OR ${mentions('address', 'praia|orla|avenida oceanica|avenida atlantica')}))` },
  // Fast food, snack counters and açaí shops are their own niches, though the base also files them as restaurants.
  { pattern: /\b(restaurantes?|comida)\b/, categories: 'Restaurant|Churrascaria|BBQ Joint|Pizzeria|Steakhouse', exclude: 'Fast Food|Burger Joint|Snack Place|Acai House|Ice Cream|Dessert Shop',
    // A name that also says restaurant stays.
    notNamed: 'acai|lanchonete|lanches|sorveteria' },
  { pattern: /\bhamburguer(ia)?s?\b/, categories: 'Burger Joint', also: `(${labels('Fast Food')} AND ${mentions('name', 'burg|mc ?donald|bob')})` },
  { pattern: /\bpizzarias?\b/, categories: 'Pizzeria' }, { pattern: /\b(bar|bares)\b/, categories: 'Bar|Pub|Brewery' },
  { pattern: /\b(lanchonetes?|lanches)\b/, categories: 'Snack Place|Burger Joint|Sandwich|Fast Food' },
  { pattern: /\b(cafeterias?|cafes?)\b/, categories: 'Café|Coffee Shop' }, { pattern: /\b(padarias?|confeitarias?)\b/, categories: 'Bakery' },
  { pattern: /\bsorveterias?\b/, categories: 'Ice Cream' }, { pattern: /\bacademias?\b/, categories: 'Gym|Fitness' },
  { pattern: /\bbarbearias?\b/, categories: 'Barbershop' }, { pattern: /\b(salao|saloes)\b/, categories: 'Hair Salon|Beauty|Nail Salon' },
  { pattern: /\bfarmacias?\b/, categories: 'Pharmacy|Drugstore' }, { pattern: /\b(dentistas?|odontologi\w*)\b/, categories: 'Dentist' },
  { pattern: /\b(oficinas?|mecanicas?)\b/, categories: 'Automotive Repair' }, { pattern: /\bpet ?shops?\b/, categories: 'Pet Supplies|Pet Service' },
  { pattern: /\b(hotel|hoteis|pousadas?)\b/, categories: 'Hotel|Inn|Bed and Breakfast' }, { pattern: /\b(roupas?|boutiques?)\b/, categories: 'Clothing|Boutique' },
  { pattern: /\b(mercados?|supermercados?|mercearias?)\b/, categories: 'Grocery|Supermarket' }
];
// A prospect has to be alive: a listing nobody touched in a year is left out of a niche search.
const NICHE_STALE_AFTER_MONTHS = 12;
// Not a product limit, only what fits in one response; the screen splits the list into pages.
const MAX_NICHE_RESULTS = 6_000;
const MOBILE = `coalesce(regexp_matches(regexp_replace(tel, '[^0-9]', '', 'g'), '^(55)?[0-9]{2}9[0-9]{8}$'), false)`;

export function nicheRule(niche: string) {
  const normalized = normalizeSearchTerm(niche);
  return NICHES.find(({ pattern }) => pattern.test(normalized)) ?? null;
}

/** A niche without its own categories is looked up by its words, in the company name or category. */
export function fsqRule(niche: string, terms: string[] = []): NicheRule | { words: string } | null {
  const mapped = nicheRule(niche);
  if (mapped) return mapped;
  const words = cleanSearchTerms([...localNicheTerms(niche), ...terms]);
  return words.length ? { words: words.join('|') } : null;
}

function kindClause(rule: NonNullable<ReturnType<typeof fsqRule>>) {
  if ('words' in rule) {
    const found = (column: string) => `regexp_matches(lower(strip_accents(${column})), ${literal(`\\b(${rule.words})(es|s)?\\b`)})`;
    return `${found('name')} OR ${found('CAST(fsq_category_labels AS VARCHAR)')}`;
  }
  const kind = `${labels(rule.categories)}${rule.exclude ? ` AND NOT ${labels(rule.exclude)}` : ''}${rule.notNamed
    ? ` AND (NOT ${mentions('name', rule.notNamed)} OR ${mentions('name', 'restaurante')})` : ''}`;
  return `(${kind})${rule.also ? ` OR ${rule.also}` : ''}`;
}

export function buildFsqNicheQuery(input: { niche: string; terms?: string[]; bounds: SearchBounds; state: string; limit?: number; now?: Date }, table = FSQ_TABLE) {
  const rule = fsqRule(input.niche, input.terms);
  if (!rule) throw new Error('Nicho sem categoria Foursquare.');
  return `
    SELECT ${COLUMNS}
    FROM ${table}
    WHERE ${openPlaces(input.bounds, input.state, NICHE_STALE_AFTER_MONTHS, input.now)}
      AND (${kindClause(rule)})
      AND address IS NOT NULL
      AND (tel IS NOT NULL OR website IS NOT NULL OR instagram IS NOT NULL)
    -- The ones that can be approached first: a mobile number, then Instagram.
    ORDER BY ${MOBILE} DESC, instagram IS NOT NULL DESC,
      CAST(website IS NOT NULL AS INTEGER) + CAST(tel IS NOT NULL AS INTEGER) DESC,
      CAST(date_refreshed AS VARCHAR) DESC
    LIMIT ${input.limit ?? MAX_NICHE_RESULTS}`;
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

class FsqTimeoutError extends Error {
  constructor() { super('A consulta Foursquare excedeu o tempo limite.'); }
}

async function runFsqQuery(sql: string, timeoutMs: number) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  let connection: DuckDBConnection | undefined;
  const query = async () => {
    // A failed connect is never kept; a slow one is, so the next attempt finds it further along.
    connectionPromise ??= connect().catch((error) => { connectionPromise = null; throw error; });
    connection = await connectionPromise;
    return (await connection.runAndReadAll(sql)).getRowObjectsJS();
  };
  try {
    return await Promise.race([query(), new Promise<never>((_, reject) => {
      timer = setTimeout(() => { connection?.interrupt(); reject(new FsqTimeoutError()); }, timeoutMs);
    })]);
  } catch (error) {
    // A broken attach or an expired token must not stay cached in a warm instance.
    if (!(error instanceof FsqTimeoutError)) connectionPromise = null;
    throw error;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

const toPlaces = (rows: Array<Record<string, unknown>>) => rows.map(normalizeFsqPlace).filter((place): place is ExternalBusiness => place !== null);

export async function searchFsqByName(input: { name: string; bounds: SearchBounds | null; state: string }, timeoutMs: number) {
  const rows = await runFsqQuery(buildFsqNameQuery(input), timeoutMs);
  return toPlaces(rows.filter((row) => fitsNameKind(input.name, row.category)))
    .filter((business) => insideCity(business, input.bounds?.outline));
}

export async function searchFsqByNiche(input: { niche: string; terms?: string[]; bounds: SearchBounds; state: string; limit?: number }, timeoutMs: number) {
  return toPlaces(await runFsqQuery(buildFsqNicheQuery(input), timeoutMs))
    .filter((business) => insideCity(business, input.bounds.outline));
}
