import { DuckDBInstance } from '@duckdb/node-api';
import { mkdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

import { isGenericBusinessName } from './osm';
import type { ExternalBusiness } from './osm';
import type { SearchBounds } from './osm';
import { cleanSearchTerms, localNicheTerms } from './research/niche-terms';

const STAC_CATALOG_URL = 'https://stac.overturemaps.org/catalog.json';
const USER_AGENT = 'AtelierApproach/1.0 contato@atelier.local';
const MAX_OVERTURE_RESULTS = 100;
const OVERTURE_QUERY_TIMEOUT_MS = 45_000;
const CATALOG_TTL_MS = 6 * 60 * 60_000;
const QUERY_CACHE_TTL_MS = 10 * 60_000;
export const DEFAULT_OVERTURE_NICHE = 'estética automotiva';
// Overture scores how likely each place is to exist at that location (0-1). Below ~0.5 it is
// mostly stale or duplicated records (e.g. chains that left the city), which looked like
// "companies that do not exist" in the research. Tunable without a deploy via env.
const DEFAULT_MIN_OVERTURE_CONFIDENCE = 0.7;
export function getMinOvertureConfidence() {
  const configured = Number(process.env.OVERTURE_MIN_CONFIDENCE);
  return Number.isFinite(configured) && configured >= 0 && configured <= 1 ? configured : DEFAULT_MIN_OVERTURE_CONFIDENCE;
}
// A generic Overture category says nothing about the activity, so the name may decide.
const GENERIC_CATEGORY_PATTERN = /^(yes|no|business|services|commercial|professional services|shopping|retail|store|business to business)?$/;
function isGenericPlaceCategory(category: string | null | undefined) {
  return GENERIC_CATEGORY_PATTERN.test(normalizeSearchTerm(category ?? ''));
}
function hasKnownNicheTaxonomy(niche: string) {
  return Object.hasOwn(NICHE_TAXONOMY_TERMS, normalizeSearchTerm(niche));
}

type OvertureRow = Record<string, unknown>;
type QueryExecutor = (sql: string) => Promise<OvertureRow[]>;
type CachedValue<T> = { expiresAt: number; value: T };
export type OvertureSearchArea = SearchBounds & { depth: number };
export type OvertureAreaResult = { businesses: ExternalBusiness[]; hitLimit: boolean };

const queryCache = new Map<string, CachedValue<OvertureAreaResult>>();
let cachedCatalog: CachedValue<string> | null = null;
let duckDbPromise: Promise<DuckDBInstance> | null = null;

const TARGET_AUTO_SERVICE_CATEGORY_PATTERN = /(^| )(automotive_repair|auto_repair|car_repair|vehicle_repair|auto_body_shop|auto_body_repair|mechanic|car_mechanic|car_wash|auto_wash|auto_detailing|car_detailing|vehicle_detailing)( |$)/;
const TARGET_AUTO_SERVICE_NAME_PATTERN = /\b(estetica automotiva|detalhamento automotivo|polimento automotivo|vitrificacao automotiva|higienizacao automotiva|lavagem automotiva|lavagem de carros|lava jato|lava rapido|oficina mecanica|oficina automotiva|mecanica automotiva|auto mecanica|automecanica|funilaria|martelinho de ouro|insulfilm|car wash|auto wash|car detailing|auto detailing|automotive detailing|auto repair|car repair|automotive repair|body shop|mechanic)\b/;
const AUTO_PRODUCT_CATEGORY_PATTERN = /(^| )(auto_parts|car_parts|vehicle_parts|tire_shop|tyre_shop|tire_dealer|auto_dealer|car_dealer|automotive_dealer|vehicle_dealer|car_accessories|auto_accessories|automotive_store|auto_parts_store)( |$)/;
const AUTO_PRODUCT_NAME_PATTERN = /\b(auto pecas|autopecas|car parts|auto parts|pecas automotivas|produtos automotivos|automotive products|loja de pecas|loja de acessorios|auto accessories|automotive accessories|concessionaria|dealership|revenda de veiculos|veiculos usados|pneus|tire shop|tyre shop)\b/;
const UNRELATED_AUTO_PLACE_PATTERN = /retirement home|casa de repouso|residencial senior|corretora de seguros|insurance|detran|protecao veicular|clube de beneficios/i;
const OPTICAL_BUSINESS_PATTERN = /(^| )(otica|oticas|otico|oticos|optica|opticas|optico|opticos|optic|optics|optical|optical store|optical shop|optician|opticians|optometrist|optometria|optometry|eyewear|eyeglass|glasses store|vision center)( |$)/;
const VEHICLE_BUSINESS_PATTERN = /(^| )(auto dealer|car dealer|car dealership|automotive dealer|vehicle dealer|used vehicle dealer|motorcycle dealer|auto sales|car sales|vehicle sales|auto repair|automotive repair|car repair|vehicle repair|auto parts|car parts|vehicle parts|car wash|auto wash|automotive store|used car dealer|concessionaria|loja de carros|loja de veiculos|revenda de veiculos|automoveis|carros usados)( |$)|\b(car multimarcas|multimarcas automotiva|multimarcas automotive|veiculos multimarcas)\b/;
const CLOTHING_CATEGORY_PATTERN = /(^| )(clothing|clothing store|clothes store|apparel|apparel store|fashion|fashion store|fashion boutique|clothing boutique|boutique|lingerie store|underwear store)( |$)/;
const CLOTHING_EXCLUDED_PRIMARY_PATTERN = /(^| )(shoe store|shoe shop|jewelry store|jewelry|jeweler|luggage store|luggage|handbag store|fashion accessories store|fashion accessories|watch store|sunglasses store|bridal shop|bridal store|bridal|wedding dress|wedding shop|costume store|costume shop|uniform store|fabric store|textile store)( |$)/;
const CLOTHING_CATEGORY_TERMS = ['clothing', 'clothing store', 'clothes store', 'apparel', 'apparel store', 'fashion', 'fashion store', 'fashion boutique', 'clothing boutique', 'boutique', 'lingerie store', 'underwear store'];
const CLOTHING_NAME_TERMS = [
  'loja de roupa', 'loja de roupas', 'roupa', 'roupas', 'vestuario', 'clothing store', 'clothing',
  'apparel store', 'apparel', 'fashion store', 'fashion boutique', 'moda feminina', 'moda masculina',
  'lingerie', 'loja de lingerie', 'lingerie store', 'underwear store', 'roupa intima'
];
const FOOD_RETAIL_CATEGORY_PATTERN = /(^| )(supermarket|grocery|grocery store|food store|food market|market|convenience store|wholesale food|food wholesaler|cash and carry|mercado|supermercado|mercearia|minimercado|distribuidor de alimentos)( |$)/;
const FOOD_RETAIL_CATEGORY_TERMS = ['supermarket', 'grocery', 'grocery store', 'food store', 'food market', 'market', 'convenience store', 'wholesale food', 'food wholesaler', 'cash and carry', 'mercado', 'supermercado', 'mercearia', 'minimercado', 'distribuidor de alimentos'];
const FOOD_BASKET_NAME_TERMS = ['cesta basica', 'cestas basicas', 'cesta de alimentos', 'cestas de alimentos', 'kit de alimentos', 'food basket', 'basic food basket'];
const INCOMPATIBLE_FOOD_CATEGORY_PATTERN = /(^| )(automotive|auto dealer|car dealer|vehicle dealer|motorcycle dealer|auto repair|automotive repair|hospital|clinic|medical center|healthcare|restaurant|bar|hotel|school|university|beauty salon|hair salon|real estate|insurance|bank|financial services)( |$)/;
const CONTACT_URL = /https?:\/\/[^\s,;]+/gi;
const NICHE_TAXONOMY_TERMS: Record<string, string[]> = {
  barbearia: ['barber', 'barber shop', 'barbershop'],
  'salao de beleza': ['beauty salon', 'hair salon'],
  'clinica odontologica': ['dentist', 'dental', 'dental clinic'],
  dentista: ['dentist', 'dental'],
  academia: ['gym', 'fitness center'],
  pilates: ['pilates studio', 'pilates studios'],
  'estudio de pilates': ['pilates', 'pilates studio'],
  'estudios de pilates': ['pilates', 'pilates studio'],
  'studio de pilates': ['pilates', 'pilates studio'],
  'studios de pilates': ['pilates', 'pilates studio'],
  cafeteria: ['cafe', 'coffee shop', 'coffeehouse', 'coffee roaster'],
  cafe: ['cafe', 'coffee shop', 'coffeehouse', 'coffee roaster'],
  restaurante: ['restaurant'],
  imobiliaria: ['real estate agency', 'real estate'],
  'pet shop': ['pet shop', 'pet store', 'pet supply'],
  'loja de roupa': ['loja de roupas', 'roupa', 'roupas', 'vestuario', 'clothing store', 'clothing', 'apparel store', 'apparel', 'fashion store', 'fashion boutique', 'womens clothing', "women's clothing", 'mens clothing', "men's clothing", 'moda feminina', 'moda masculina', 'lingerie', 'loja de lingerie', 'lingerie store', 'lingerie shop', 'underwear store', 'intimate apparel', 'roupa intima'],
  'loja de roupas': ['loja de roupa', 'roupa', 'roupas', 'vestuario', 'clothing store', 'clothing', 'apparel store', 'apparel', 'fashion store', 'fashion boutique', 'womens clothing', "women's clothing", 'mens clothing', "men's clothing", 'moda feminina', 'moda masculina', 'lingerie', 'loja de lingerie', 'lingerie store', 'lingerie shop', 'underwear store', 'intimate apparel', 'roupa intima'],
  roupas: ['loja de roupa', 'loja de roupas', 'vestuario', 'clothing store', 'clothing', 'apparel store', 'apparel', 'fashion store', 'fashion boutique', 'womens clothing', "women's clothing", 'mens clothing', "men's clothing", 'moda feminina', 'moda masculina', 'lingerie', 'loja de lingerie', 'lingerie store', 'lingerie shop', 'underwear store', 'intimate apparel', 'roupa intima'],
  vestuario: ['loja de roupa', 'loja de roupas', 'roupas', 'clothing store', 'clothing', 'apparel store', 'apparel', 'fashion store', 'fashion boutique', 'womens clothing', "women's clothing", 'mens clothing', "men's clothing", 'moda feminina', 'moda masculina', 'lingerie', 'loja de lingerie', 'lingerie store', 'lingerie shop', 'underwear store', 'intimate apparel', 'roupa intima'],
  'clothing store': ['clothing', 'apparel store', 'apparel', 'loja de roupa', 'loja de roupas', 'roupas', 'vestuario', 'fashion store', 'fashion boutique', 'womens clothing', "women's clothing", 'mens clothing', "men's clothing", 'moda feminina', 'moda masculina', 'lingerie', 'loja de lingerie', 'lingerie store', 'lingerie shop', 'underwear store', 'intimate apparel', 'roupa intima'],
  clothing: ['clothing store', 'apparel store', 'apparel', 'loja de roupa', 'loja de roupas', 'roupas', 'vestuario', 'fashion store', 'fashion boutique', 'womens clothing', "women's clothing", 'mens clothing', "men's clothing", 'moda feminina', 'moda masculina', 'lingerie', 'loja de lingerie', 'lingerie store', 'lingerie shop', 'underwear store', 'intimate apparel', 'roupa intima'],
  'apparel store': ['clothing store', 'clothing', 'apparel', 'loja de roupa', 'loja de roupas', 'roupas', 'vestuario', 'fashion store', 'fashion boutique', 'womens clothing', "women's clothing", 'mens clothing', "men's clothing", 'moda feminina', 'moda masculina', 'lingerie', 'loja de lingerie', 'lingerie store', 'lingerie shop', 'underwear store', 'intimate apparel', 'roupa intima'],
  'fashion store': ['fashion boutique', 'apparel store', 'apparel', 'clothing store', 'clothing', 'loja de roupa', 'loja de roupas', 'moda feminina', 'moda masculina'],
  'fashion boutique': ['fashion store', 'apparel store', 'apparel', 'clothing store', 'clothing', 'loja de roupa', 'loja de roupas', 'moda feminina', 'moda masculina'],
  'moda feminina': ['loja de roupa', 'loja de roupas', 'roupas', 'vestuario', 'fashion store', 'fashion boutique', 'womens clothing', "women's clothing", 'lingerie', 'loja de lingerie', 'roupa intima'],
  'moda masculina': ['loja de roupa', 'loja de roupas', 'roupas', 'vestuario', 'fashion store', 'fashion boutique', 'mens clothing', "men's clothing"],
  'womens clothing': ['women’s clothing', 'fashion store', 'fashion boutique', 'apparel', 'clothing', 'loja de roupa', 'moda feminina'],
  "women's clothing": ['womens clothing', 'fashion store', 'fashion boutique', 'apparel', 'clothing', 'loja de roupa', 'moda feminina'],
  'mens clothing': ['men’s clothing', 'fashion store', 'fashion boutique', 'apparel', 'clothing', 'loja de roupa', 'moda masculina'],
  multimarcas: ['multimarcas', 'loja de roupa', 'loja de roupas', 'roupas', 'vestuario', 'clothing store', 'clothing', 'apparel store', 'fashion store', 'fashion boutique', 'moda feminina', 'moda masculina', 'lingerie'],
  'cesta basica': ['cestas basicas', 'cesta de alimentos', 'cestas de alimentos', 'kit de alimentos', 'food basket', 'basic food basket', 'grocery store', 'supermarket', 'food store', 'food market', 'mercado', 'supermercado', 'mercearia'],
  'cestas basicas': ['cesta basica', 'cesta de alimentos', 'cestas de alimentos', 'kit de alimentos', 'food basket', 'basic food basket', 'grocery store', 'supermarket', 'food store', 'food market', 'mercado', 'supermercado', 'mercearia'],
  "men's clothing": ['mens clothing', 'fashion store', 'fashion boutique', 'apparel', 'clothing', 'loja de roupa', 'moda masculina'],
  oficina: ['automotive repair', 'auto repair', 'mechanic'],
  'oficina mecanica': ['automotive repair', 'auto repair', 'mechanic'],
  'lava jato': ['car wash', 'auto wash'],
  'estetica automotiva': ['auto detailing', 'car detailing', 'auto repair', 'car wash']
};

export type OvertureSearchCriteria = { niche: string; businessName?: string; release?: string; terms?: string[] };

/** A niche without hand-written rules, matched through translated terms. */
export function isCustomNiche(niche: string) {
  return !isDefaultAutomotiveNiche(niche) && !isClothingNiche(niche) && !isFoodBasketNiche(niche) && !hasKnownNicheTaxonomy(niche);
}

const NATIONAL_FOCUS_POINTS = [
  { longitude: -43.2, latitude: -22.9 }, // Rio de Janeiro
  { longitude: -46.63, latitude: -23.55 }, // São Paulo
  { longitude: -38.5, latitude: -12.97 }, // Salvador
  { longitude: -43.94, latitude: -19.92 }, // Belo Horizonte
  { longitude: -49.27, latitude: -25.43 }, // Curitiba
  { longitude: -51.23, latitude: -30.03 }, // Porto Alegre
  { longitude: -47.88, latitude: -15.79 }, // Brasília
  { longitude: -34.88, latitude: -8.05 }, // Recife
  { longitude: -38.54, latitude: -3.73 }, // Fortaleza
  { longitude: -60.02, latitude: -3.1 }, // Manaus
  { longitude: -48.49, latitude: -1.45 } // Belém
];

export function planOvertureSearchAreas(bounds: SearchBounds, national = false, region = ''): OvertureSearchArea[] {
  validateBounds(bounds);
  const areas: OvertureSearchArea[] = [];
  for (let south = bounds.south; south < bounds.north; south += 1) {
    for (let west = bounds.west; west < bounds.east; west += 1) {
      areas.push({
        west, south, east: Math.min(west + 1, bounds.east), north: Math.min(south + 1, bounds.north), depth: 0
      });
    }
  }

  if (!national) {
    const normalizedRegion = normalizeText(region);
    const focus = normalizedRegion.includes('rio de janeiro') ? NATIONAL_FOCUS_POINTS[0]
      : normalizedRegion.includes('sao paulo') ? NATIONAL_FOCUS_POINTS[1]
        : normalizedRegion.includes('bahia') ? NATIONAL_FOCUS_POINTS[2]
          : { longitude: (bounds.west + bounds.east) / 2, latitude: (bounds.south + bounds.north) / 2 };
    return areas.sort((first, second) => areaDistance(first, focus) - areaDistance(second, focus));
  }

  const firstAreas = NATIONAL_FOCUS_POINTS.flatMap((point) => {
    const area = areas.find((candidate) => areaContains(candidate, point));
    return area ? [area] : [];
  });
  const prioritized = [...new Set(firstAreas)];
  const rest = areas.filter((area) => !prioritized.includes(area));
  rest.sort((first, second) => Math.min(...NATIONAL_FOCUS_POINTS.map((point) => areaDistance(first, point)))
    - Math.min(...NATIONAL_FOCUS_POINTS.map((point) => areaDistance(second, point))));
  return [...prioritized, ...rest];
}

export function splitOvertureSearchArea(area: OvertureSearchArea): OvertureSearchArea[] {
  if (area.depth >= 6 || (area.east - area.west <= 0.05 && area.north - area.south <= 0.05)) return [];
  const middleLongitude = (area.west + area.east) / 2;
  const middleLatitude = (area.south + area.north) / 2;
  return [
    { west: area.west, east: middleLongitude, south: area.south, north: middleLatitude, depth: area.depth + 1 },
    { west: middleLongitude, east: area.east, south: area.south, north: middleLatitude, depth: area.depth + 1 },
    { west: area.west, east: middleLongitude, south: middleLatitude, north: area.north, depth: area.depth + 1 },
    { west: middleLongitude, east: area.east, south: middleLatitude, north: area.north, depth: area.depth + 1 }
  ];
}

function areaContains(area: SearchBounds, point: { longitude: number; latitude: number }) {
  return point.longitude >= area.west && point.longitude < area.east
    && point.latitude >= area.south && point.latitude < area.north;
}

function areaDistance(area: SearchBounds, point: { longitude: number; latitude: number }) {
  const longitude = (area.west + area.east) / 2 - point.longitude;
  const latitude = (area.south + area.north) / 2 - point.latitude;
  return longitude * longitude + latitude * latitude;
}

export async function searchOvertureBusinesses(
  bounds: SearchBounds,
  criteria: OvertureSearchCriteria = { niche: DEFAULT_OVERTURE_NICHE }
): Promise<ExternalBusiness[]> {
  return (await searchOvertureArea(bounds, criteria)).businesses;
}

export async function searchOvertureArea(
  bounds: SearchBounds,
  criteria: OvertureSearchCriteria = { niche: DEFAULT_OVERTURE_NICHE }
): Promise<OvertureAreaResult> {
  const key = `${bounds.west},${bounds.south},${bounds.east},${bounds.north}:${normalizeSearchTerm(criteria.niche)}:${normalizeSearchTerm(criteria.businessName ?? '')}:${cleanSearchTerms(criteria.terms).join('|')}:${criteria.release ?? 'latest'}:${getMinOvertureConfidence()}`;
  const cached = queryCache.get(key);
  if (cached && cached.expiresAt > Date.now()) return cached.value;

  const release = criteria.release ?? await getLatestRelease();
  const files = (await executeDuckDbQuery(buildStacFileQuery(bounds, release)))
    .map((row) => stringValue(row.url))
    .filter((url): url is string => Boolean(url && isOverturePlaceFile(url, release)));
  if (!files.length) return { businesses: [], hitLimit: false };
  const rows = await executeDuckDbQuery(buildOvertureQuery(bounds, release, files, criteria));
  const result = { businesses: normalizeOverturePlaces(rows, criteria), hitLimit: rows.length >= MAX_OVERTURE_RESULTS };
  queryCache.set(key, { value: result, expiresAt: Date.now() + QUERY_CACHE_TTL_MS });
  removeExpiredQueries();
  return result;
}

export async function getOvertureRelease() {
  return getLatestRelease();
}

export function normalizeOverturePlaces(
  rows: OvertureRow[],
  criteria: OvertureSearchCriteria = { niche: DEFAULT_OVERTURE_NICHE }
): ExternalBusiness[] {
  const businesses: ExternalBusiness[] = [];
  const seenIds = new Set<string>();

  for (const row of rows) {
    const id = stringValue(row.id);
    if (!id || seenIds.has(id)) continue;

    const category = stringValue(row.category) || stringValue(row.category_path);
    const categoryHierarchy = stringValue(row.category_hierarchy);
    const name = [stringValue(row.name), stringValue(row.brand_name)].find((candidate) =>
      candidate && isUsefulPlaceName(candidate) && normalizeIdentityLabel(candidate) !== normalizeIdentityLabel(category ?? '')
    );
    if (!name) continue;
    if (!matchesOvertureSearch({ name, category, categoryHierarchy }, criteria)) continue;
    if (!criteria.businessName && isDefaultAutomotiveNiche(criteria.niche)) {
      if (UNRELATED_AUTO_PLACE_PATTERN.test(normalizeText(`${category ?? ''} ${categoryHierarchy ?? ''} ${name}`))) continue;
      if (!isTargetAutomotiveService(category, categoryHierarchy, name)) continue;
    }
    if (stringValue(row.operating_status)?.toLowerCase() === 'permanently_closed') continue;

    seenIds.add(id);
    const website = stringValue(row.website);
    const contactUrls = [website, ...[...String(row.socials ?? '').matchAll(CONTACT_URL)].map((match) => match[0])]
      .filter((value): value is string => Boolean(value));
    businesses.push({
      osmId: `overture/${id}`,
      name: name?.trim() || 'Nome comercial não informado',
      phone: fixBrazilianPhone(stringValue(row.phone), stringValue(row.country)),
      website: website && !isSocialContactUrl(website) ? website : null,
      instagram: contactUrls.find((url) => urlHost(url) === 'instagram.com') ?? null,
      whatsapp: contactUrls.find((url) => ['wa.me', 'api.whatsapp.com', 'wa.link'].includes(urlHost(url))) ?? null,
      address: placeAddress(row),
      category: category?.trim() || null,
      ...(categoryHierarchy?.trim() ? { categoryHierarchy: categoryHierarchy.trim() } : {}),
      latitude: numberValue(row.latitude),
      longitude: numberValue(row.longitude),
      source: 'Overture'
    });
  }

  const typedName = normalizeSearchTerm(criteria.businessName ?? '');
  return typedName ? rankByNameSimilarity(businesses, typedName) : businesses;
}

/**
 * Some Overture records list a Brazilian number as "+" + DDD + subscriber without the 55
 * country code (e.g. +51980283963 for Porto Alegre), which would produce a wrong WhatsApp link.
 */
export function fixBrazilianPhone(phone: string | null, country: string | null) {
  if (!phone || country?.toUpperCase() !== 'BR' || !phone.trim().startsWith('+')) return phone;
  const digits = phone.replace(/\D/g, '');
  if (digits.startsWith('55')) return phone;
  return /^[1-9][1-9](?:9\d{8}|[2-5]\d{7})$/.test(digits) ? `+55${digits}` : phone;
}

/** Best name match first: exact, then starts-with, then contains, then fuzzy matches. */
function rankByNameSimilarity(businesses: ExternalBusiness[], typedName: string) {
  const rank = (name: string) => {
    const normalized = normalizeSearchTerm(name);
    if (normalized === typedName) return 0;
    if (normalized.startsWith(typedName)) return 1;
    return normalized.includes(typedName) ? 2 : 3;
  };
  return businesses
    .map((business, index) => ({ business, index, rank: rank(business.name) }))
    .sort((first, second) => first.rank - second.rank || first.business.name.length - second.business.name.length || first.index - second.index)
    .map(({ business }) => business);
}

export function mergeBusinessSources(osmBusinesses: ExternalBusiness[], overtureBusinesses: ExternalBusiness[]) {
  const merged = [...osmBusinesses];

  for (const overtureBusiness of overtureBusinesses) {
    const duplicate = merged.find((candidate) => sameNamedPlace(candidate, overtureBusiness));
    if (!duplicate) {
      merged.push(overtureBusiness);
      continue;
    }

    const index = merged.indexOf(duplicate);
    merged[index] = {
      ...duplicate,
      name: isUsefulPlaceName(duplicate.name) ? duplicate.name : overtureBusiness.name,
      phone: duplicate.phone ?? overtureBusiness.phone,
      website: duplicate.website ?? overtureBusiness.website,
      instagram: duplicate.instagram ?? overtureBusiness.instagram,
      whatsapp: duplicate.whatsapp ?? overtureBusiness.whatsapp,
      address: duplicate.address ?? overtureBusiness.address,
      category: duplicate.category && !['yes', 'no'].includes(normalizeText(duplicate.category))
        ? duplicate.category
        : overtureBusiness.category ?? duplicate.category,
      source: 'OpenStreetMap + Overture'
    };
  }

  return merged;
}

export function buildStacFileQuery(bounds: SearchBounds, release: string) {
  if (!/^\d{4}-\d{2}-\d{2}\.\d+$/.test(release)) throw new Error('Versão de dados Overture inválida.');
  validateBounds(bounds);
  const stacUrl = `https://stac.overturemaps.org/${release}/collections.parquet`;
  return `
    SELECT assets.aws.alternate.s3.href AS url
    FROM read_parquet('${stacUrl}')
    WHERE assets.aws.alternate.s3.href LIKE '%/theme=places/type=place/%'
      AND bbox.xmin <= ${bounds.east}
      AND bbox.xmax >= ${bounds.west}
      AND bbox.ymin <= ${bounds.north}
      AND bbox.ymax >= ${bounds.south}
  `;
}

export function buildDuckDbInstanceConfig(
  runtimeDirectory = join(tmpdir(), 'atelier-approach', 'duckdb')
) {
  const normalizedDirectory = runtimeDirectory.replaceAll('\\', '/');
  return {
    threads: '2',
    home_directory: normalizedDirectory,
    extension_directory: `${normalizedDirectory}/extensions`
  };
}

export function buildOvertureQuery(
  bounds: SearchBounds,
  release: string,
  files: string[],
  criteria: OvertureSearchCriteria = { niche: DEFAULT_OVERTURE_NICHE }
) {
  if (!/^\d{4}-\d{2}-\d{2}\.\d+$/.test(release)) throw new Error('Versão de dados Overture inválida.');
  validateBounds(bounds);
  if (!files.length || files.some((file) => !isOverturePlaceFile(file, release))) {
    throw new Error('Índice STAC retornou arquivos Overture inválidos.');
  }

  const placesPaths = `[${files.map((file) => `'${file.replaceAll("'", "''")}'`).join(', ')}]`;
  const categoryText = "translate(lower(concat_ws(' ', coalesce(taxonomy.primary, ''), array_to_string(taxonomy.hierarchy, ' '), coalesce(basic_category, ''))), 'áàâãéêíóôõúç', 'aaaaeeiooouc')";
  const nameText = "translate(lower(concat_ws(' ', coalesce(names.primary, ''), coalesce(brand.names.primary, ''))), 'áàâãéêíóôõúç', 'aaaaeeiooouc')";
  const opticalSearchText = `regexp_replace(replace(replace(${categoryText} || ' ' || ${nameText}, '_', ' '), '-', ' '), '\\s+', ' ', 'g')`;
  const searchCondition = buildOvertureSearchCondition(categoryText, nameText, criteria);
  const automotiveProductExclusion = !criteria.businessName && isDefaultAutomotiveNiche(criteria.niche)
    ? `AND NOT regexp_matches(${categoryText}, '${AUTO_PRODUCT_CATEGORY_PATTERN.source.replaceAll("'", "''")}')
      AND (NOT regexp_matches(${nameText}, '${AUTO_PRODUCT_NAME_PATTERN.source.replaceAll("'", "''")}')
        OR regexp_matches(${nameText}, '${TARGET_AUTO_SERVICE_NAME_PATTERN.source.replaceAll("'", "''")}'))`
    : '';
  const primaryCategoryText = "regexp_replace(replace(replace(translate(lower(coalesce(taxonomy.primary, '')), 'áàâãéêíóôõúç', 'aaaaeeiooouc'), '_', ' '), '-', ' '), '\\s+', ' ', 'g')";
  const opticalBusinessExclusion = !criteria.businessName && isClothingNiche(criteria.niche)
    ? `AND NOT regexp_matches(${opticalSearchText}, '${OPTICAL_BUSINESS_PATTERN.source.replaceAll("'", "''")}')
      AND NOT regexp_matches(${primaryCategoryText}, '${CLOTHING_EXCLUDED_PRIMARY_PATTERN.source.replaceAll("'", "''")}')`
    : '';
  return `
    SELECT
      id,
      coalesce(names.primary, brand.names.primary) AS name,
      brand.names.primary AS brand_name,
      coalesce(taxonomy.primary, basic_category) AS category,
      array_to_string(taxonomy.hierarchy, ' ') AS category_hierarchy,
      addresses[1].freeform AS address,
      addresses[1].locality AS locality,
      addresses[1].region AS region,
      addresses[1].country AS country,
      phones[1] AS phone,
      websites[1] AS website,
      array_to_string(socials, ' ') AS socials,
      ST_Y(geometry) AS latitude,
      ST_X(geometry) AS longitude,
      operating_status,
      confidence
    FROM read_parquet(${placesPaths}, filename = true, hive_partitioning = 1)
    WHERE bbox.xmin BETWEEN ${bounds.west} AND ${bounds.east}
      AND bbox.ymin BETWEEN ${bounds.south} AND ${bounds.north}
      AND operating_status IS DISTINCT FROM 'permanently_closed'
      ${criteria.businessName ? '' : `AND coalesce(confidence, 0) >= ${getMinOvertureConfidence()}`}
      AND ${searchCondition}
      ${automotiveProductExclusion}
      ${opticalBusinessExclusion}
    ORDER BY coalesce(confidence, 0) DESC, (phones[1] IS NOT NULL) DESC, (websites[1] IS NOT NULL) DESC, id
    LIMIT ${MAX_OVERTURE_RESULTS}
  `;
}

export function matchesOvertureSearch(
  business: Pick<ExternalBusiness, 'name' | 'category'> & { categoryHierarchy?: string | null },
  criteria: OvertureSearchCriteria
) {
  const businessName = normalizeSearchTerm(criteria.businessName ?? '');
  if (businessName) return nameMatchesQuery(normalizeSearchTerm(business.name), businessName);

  if (isDefaultAutomotiveNiche(criteria.niche)) {
    return isTargetAutomotiveService(business.category ?? null, business.categoryHierarchy ?? null, business.name);
  }

  const normalizedNiche = normalizeSearchTerm(criteria.niche);
  const searchableText = normalizeSearchTerm(`${business.category ?? ''} ${business.categoryHierarchy ?? ''} ${business.name}`);
  if (isClothingNiche(normalizedNiche)) {
    if (OPTICAL_BUSINESS_PATTERN.test(searchableText) || VEHICLE_BUSINESS_PATTERN.test(searchableText)) return false;
    // Shoes, jewelry and bags share the "fashion" hierarchy but are not clothing stores.
    if (CLOTHING_EXCLUDED_PRIMARY_PATTERN.test(normalizeSearchTerm(business.category ?? ''))) return false;
    // The shared "fashion" hierarchy also holds bridal shops, tailors, etc.: trust the specific
    // category, and only fall back to the hierarchy when Overture gave no specific one.
    const categoryText = isGenericPlaceCategory(business.category)
      ? normalizeSearchTerm(`${business.category ?? ''} ${business.categoryHierarchy ?? ''}`)
      : normalizeSearchTerm(business.category ?? '');
    const hasClothingCategory = CLOTHING_CATEGORY_PATTERN.test(categoryText);
    const hasClothingNameEvidence = CLOTHING_NAME_TERMS.some((term) => matchesWholeSearchPhrase(normalizeSearchTerm(business.name), term));
    // "Multimarcas" is common in car dealer names. It only means clothing here
    // when Overture also identifies an apparel category or the name says clothing.
    if (normalizedNiche === 'multimarcas' && !hasClothingCategory && !hasClothingNameEvidence) return false;
    if (!hasClothingCategory && !(hasClothingNameEvidence && isGenericPlaceCategory(business.category))) return false;
    return true;
  }

  if (isFoodBasketNiche(normalizedNiche)) {
    const categoryText = normalizeSearchTerm(`${business.category ?? ''} ${business.categoryHierarchy ?? ''}`);
    if (INCOMPATIBLE_FOOD_CATEGORY_PATTERN.test(categoryText)) return false;
    const hasFoodRetailCategory = FOOD_RETAIL_CATEGORY_PATTERN.test(categoryText);
    const hasBasketNameEvidence = FOOD_BASKET_NAME_TERMS.some((term) => matchesWholeSearchPhrase(normalizeSearchTerm(business.name), term));
    return hasFoodRetailCategory || hasBasketNameEvidence;
  }

  // A café keyword in a hospital's name does not establish a café business.
  // Keep unknown/broad classifications and cafés located inside hospitals.
  if (['cafe', 'cafeteria'].includes(normalizeSearchTerm(criteria.niche))
    && /^(hospital|medical_center|health_center|healthcare|clinic|medical_clinic)$/.test(normalizeText(business.category ?? ''))) {
    return false;
  }

  const terms = getNicheSearchTerms(criteria.niche, criteria.terms);
  // Car air conditioning, car glass etc. share words with building services.
  if (isCustomNiche(criteria.niche) && !terms.some((term) => /\b(auto|automotiv|carro|veicul|moto)/.test(term))
    && /^(automotive|auto |car )/.test(normalizeSearchTerm(business.category ?? ''))) return false;
  if (hasKnownNicheTaxonomy(criteria.niche) && !isGenericPlaceCategory(business.category)) {
    // The place has a specific category: a niche word in its name is not enough
    // ("Restaurante ..." classified as a hotel is not a restaurant).
    const categoryOnly = normalizeSearchTerm(`${business.category ?? ''} ${business.categoryHierarchy ?? ''}`);
    return terms.some((term) => matchesWholeSearchPhrase(categoryOnly, term));
  }
  return terms.some((term) => matchesWholeSearchPhrase(searchableText, term));
}

function maxTypos(token: string) {
  return token.length >= 8 ? 2 : token.length >= 5 ? 1 : 0;
}

function levenshtein(first: string, second: string) {
  const previous = Array.from({ length: second.length + 1 }, (_, index) => index);
  for (let row = 1; row <= first.length; row += 1) {
    let diagonal = previous[0];
    previous[0] = row;
    for (let column = 1; column <= second.length; column += 1) {
      const above = previous[column];
      previous[column] = Math.min(
        previous[column] + 1,
        previous[column - 1] + 1,
        diagonal + (first[row - 1] === second[column - 1] ? 0 : 1)
      );
      diagonal = above;
    }
  }
  return previous[second.length];
}

/** Same rule as the SQL search: each typed word matches a name word exactly, as a prefix or within a few typos. */
export function nameMatchesQuery(normalizedName: string, normalizedQuery: string) {
  if (normalizedName.includes(normalizedQuery)) return true;
  const words = normalizedName.split(' ').filter(Boolean);
  return normalizedQuery.split(' ').filter(Boolean).every((token) => words.some((word) =>
    word === token
    || (token.length >= 3 && word.startsWith(token))
    || (maxTypos(token) > 0 && levenshtein(word, token) <= maxTypos(token))));
}

function isClothingNiche(niche: string) {
  return ['loja de roupa', 'loja de roupas', 'roupas', 'vestuario', 'clothing', 'clothing store', 'apparel', 'apparel store',
    'fashion store', 'fashion boutique', 'moda feminina', 'moda masculina', 'womens clothing', "women's clothing", 'mens clothing', "men's clothing", 'multimarcas']
    .includes(normalizeSearchTerm(niche));
}

function isFoodBasketNiche(niche: string) {
  return ['cesta basica', 'cestas basicas'].includes(normalizeSearchTerm(niche));
}

function buildOvertureSearchCondition(
  categoryText: string,
  nameText: string,
  criteria: OvertureSearchCriteria
) {
  const businessName = normalizeSearchTerm(criteria.businessName ?? '');
  const normalizedCategoryText = `regexp_replace(replace(replace(${categoryText}, '_', ' '), '-', ' '), '\\s+', ' ', 'g')`;
  const normalizedNameText = `regexp_replace(replace(replace(${nameText}, '_', ' '), '-', ' '), '\\s+', ' ', 'g')`;
  if (businessName) {
    // Like a search box: every typed word must match a word of the name, tolerating small typos.
    const tokens = businessName.split(' ').filter(Boolean);
    const tokenConditions = tokens.map((token) => {
      const literal = escapeSqlString(token);
      const typos = maxTypos(token);
      const prefix = token.length >= 3 ? ` OR starts_with(word, '${literal}')` : '';
      const fuzzy = typos > 0 ? ` OR levenshtein(word, '${literal}') <= ${typos}` : '';
      return `list_bool_or(list_transform(string_split(${normalizedNameText}, ' '), word -> word = '${literal}'${prefix}${fuzzy}))`;
    });
    return `(contains(${normalizedNameText}, '${escapeSqlString(businessName)}') OR (${tokenConditions.join(' AND ')}))`;
  }
  if (isDefaultAutomotiveNiche(criteria.niche)) {
    const serviceCategories = TARGET_AUTO_SERVICE_CATEGORY_PATTERN.source.replaceAll("'", "''");
    const serviceNames = TARGET_AUTO_SERVICE_NAME_PATTERN.source.replaceAll("'", "''");
    return `(regexp_matches(${categoryText}, '${serviceCategories}') OR regexp_matches(${nameText}, '${serviceNames}'))`;
  }
  const terms = getNicheSearchTerms(criteria.niche, criteria.terms);
  const phrase = (term: string) => escapeSqlString(`(^|[^a-z0-9])${escapeRegex(term)}([^a-z0-9]|$)`);
  const categoryMatches = terms.map((term) => `regexp_matches(${normalizedCategoryText}, '${phrase(term)}')`).join(' OR ');
  const nameMatches = terms.map((term) => `regexp_matches(${normalizedNameText}, '${phrase(term)}')`).join(' OR ');
  if (!hasKnownNicheTaxonomy(criteria.niche)) return `((${categoryMatches}) OR (${nameMatches}))`;
  // Known niche: the name only counts when Overture has no specific category for the place.
  const genericPrimary = `regexp_matches(regexp_replace(replace(replace(coalesce(lower(taxonomy.primary), ''), '_', ' '), '-', ' '), '\\s+', ' ', 'g'), '${escapeSqlString(GENERIC_CATEGORY_PATTERN.source)}')`;
  return `((${categoryMatches}) OR (${genericPrimary} AND (${nameMatches})))`;
}

function getNicheSearchTerms(niche: string, extraTerms?: string[]) {
  const normalizedNiche = normalizeSearchTerm(niche);
  if (isClothingNiche(normalizedNiche)) {
    return Array.from(new Set([
      ...CLOTHING_CATEGORY_TERMS,
      ...CLOTHING_NAME_TERMS,
      ...(normalizedNiche === 'multimarcas' ? ['multimarcas'] : [])
    ]));
  }
  if (isFoodBasketNiche(normalizedNiche)) {
    return Array.from(new Set([...FOOD_BASKET_NAME_TERMS, ...FOOD_RETAIL_CATEGORY_TERMS]));
  }
  const aliases = NICHE_TAXONOMY_TERMS[normalizedNiche] ?? [];
  const custom = isCustomNiche(normalizedNiche) ? [...localNicheTerms(niche), ...cleanSearchTerms(extraTerms)] : [];
  return Array.from(new Set([normalizedNiche, ...aliases.map(normalizeSearchTerm), ...custom].filter(Boolean)));
}

function normalizeSearchTerm(value: string) {
  return normalizeText(value).replace(/[-_]+/g, ' ').replace(/\s+/g, ' ').trim();
}

function normalizeIdentityLabel(value: string) {
  return normalizeText(value).replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
}

function escapeSqlString(value: string) {
  return value.replaceAll("'", "''");
}

function escapeRegex(value: string) {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function matchesWholeSearchPhrase(text: string, phrase: string) {
  return new RegExp(`(^|[^a-z0-9])${escapeRegex(phrase)}([^a-z0-9]|$)`).test(text);
}

function isDefaultAutomotiveNiche(niche: string) {
  return normalizeSearchTerm(niche) === normalizeSearchTerm(DEFAULT_OVERTURE_NICHE);
}

function isOverturePlaceFile(url: string, release: string) {
  return url.startsWith(`s3://overturemaps-us-west-2/release/${release}/theme=places/type=place/`)
    && url.endsWith('.parquet');
}

function sameNamedPlace(first: ExternalBusiness, second: ExternalBusiness) {
  const firstName = normalizeText(first.name);
  const secondName = normalizeText(second.name);
  if (typeof first.latitude === 'number' && typeof first.longitude === 'number'
    && typeof second.latitude === 'number' && typeof second.longitude === 'number') {
    const distance = distanceMeters(first.latitude, first.longitude, second.latitude, second.longitude);
    if (!isUsefulPlaceName(first.name) || !isUsefulPlaceName(second.name)) {
      const firstCategory = mergeCategoryIdentity(first.category);
      const secondCategory = mergeCategoryIdentity(second.category);
      return distance <= 15 && Boolean(firstCategory && firstCategory === secondCategory);
    }
    return firstName === secondName && distance <= 60;
  }
  return isUsefulPlaceName(first.name) && isUsefulPlaceName(second.name) && firstName === secondName
    && Boolean(first.address && second.address && normalizeText(first.address) === normalizeText(second.address));
}

function mergeCategoryIdentity(category: string | null | undefined) {
  const normalized = normalizeIdentityLabel(category ?? '');
  if (!normalized || ['yes', 'no', 'business', 'services', 'commercial'].includes(normalized)) return null;
  if (['oficina mecanica', 'automotive repair', 'auto repair', 'car repair', 'vehicle repair'].includes(normalized)) {
    return 'automotive repair';
  }
  return normalized;
}

function isUsefulPlaceName(name: string) {
  return Boolean(name.trim())
    && !['nome comercial nao informado', 'yes', 'no'].includes(normalizeText(name))
    && !isGenericBusinessName(name);
}

function isTargetAutomotiveService(category: string | null, categoryHierarchy: string | null, name: string) {
  const normalizedCategory = normalizeText(`${category ?? ''} ${categoryHierarchy ?? ''}`);
  const normalizedName = normalizeText(name).replace(/[-_]+/g, ' ');
  const explicitServiceName = TARGET_AUTO_SERVICE_NAME_PATTERN.test(normalizedName);

  if (AUTO_PRODUCT_CATEGORY_PATTERN.test(normalizedCategory)) return false;
  if (AUTO_PRODUCT_NAME_PATTERN.test(normalizedName) && !explicitServiceName) return false;

  return TARGET_AUTO_SERVICE_CATEGORY_PATTERN.test(normalizedCategory) || explicitServiceName;
}

function distanceMeters(latitudeA: number, longitudeA: number, latitudeB: number, longitudeB: number) {
  const radians = (degrees: number) => degrees * Math.PI / 180;
  const deltaLatitude = radians(latitudeB - latitudeA);
  const deltaLongitude = radians(longitudeB - longitudeA);
  const a = Math.sin(deltaLatitude / 2) ** 2
    + Math.cos(radians(latitudeA)) * Math.cos(radians(latitudeB)) * Math.sin(deltaLongitude / 2) ** 2;
  return 6_371_000 * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function normalizeText(value: string) {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase().replace(/\s+/g, ' ');
}

function urlHost(value: string) {
  try { return new URL(value).hostname.toLowerCase().replace(/^www\./, ''); }
  catch { return ''; }
}

function isSocialContactUrl(value: string) {
  return ['instagram.com', 'wa.me', 'api.whatsapp.com', 'wa.link', 'facebook.com', 'fb.com', 'tiktok.com'].includes(urlHost(value));
}

function placeAddress(row: OvertureRow) {
  const values = [row.address, row.locality, row.region].map(stringValue).filter((value): value is string => Boolean(value));
  const unique = values.filter((value, index) => !values.slice(0, index).some((previous) => previous.toLowerCase().includes(value.toLowerCase())));
  if (stringValue(row.country)?.toUpperCase() === 'BR') unique.push('Brasil');
  return unique.join(', ') || null;
}

function stringValue(value: unknown) {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function numberValue(value: unknown) {
  const number = typeof value === 'number' ? value : Number(value);
  return Number.isFinite(number) ? number : null;
}

function validateBounds(bounds: SearchBounds) {
  const values = [bounds.west, bounds.south, bounds.east, bounds.north];
  if (values.some((value) => !Number.isFinite(value)) || bounds.west >= bounds.east || bounds.south >= bounds.north) {
    throw new Error('Área de pesquisa inválida para Overture.');
  }
}

async function getLatestRelease() {
  if (cachedCatalog && cachedCatalog.expiresAt > Date.now()) return cachedCatalog.value;

  const response = await fetch(STAC_CATALOG_URL, {
    signal: AbortSignal.timeout(12_000),
    headers: { Accept: 'application/json', 'User-Agent': USER_AGENT }
  });
  if (!response.ok) throw new Error(`Catálogo Overture indisponível (${response.status}).`);

  const catalog = await response.json() as { latest?: unknown };
  if (typeof catalog.latest !== 'string' || !/^\d{4}-\d{2}-\d{2}\.\d+$/.test(catalog.latest)) {
    throw new Error('O catálogo Overture não informou uma versão válida.');
  }

  cachedCatalog = { value: catalog.latest, expiresAt: Date.now() + CATALOG_TTL_MS };
  return catalog.latest;
}

async function executeDuckDbQuery(sql: string): Promise<OvertureRow[]> {
  duckDbPromise ??= createDuckDbInstance();
  const instance = await duckDbPromise;
  const connection = await instance.connect();
  let timeout: ReturnType<typeof setTimeout> | undefined;

  try {
    await connection.run("INSTALL httpfs; LOAD httpfs; INSTALL spatial; LOAD spatial; SET s3_region='us-west-2';");
    const queryPromise = connection.runAndReadAll(sql);
    const queryTimeout = new Promise<never>((_, reject) => {
      timeout = setTimeout(() => {
        connection.interrupt();
        reject(new Error('A consulta Overture excedeu o tempo limite.'));
      }, OVERTURE_QUERY_TIMEOUT_MS);
    });
    const reader = await Promise.race([queryPromise, queryTimeout]);
    return reader.getRowObjectsJS() as OvertureRow[];
  } finally {
    if (timeout) clearTimeout(timeout);
    connection.closeSync();
  }
}

async function createDuckDbInstance() {
  const config = buildDuckDbInstanceConfig();
  await mkdir(config.extension_directory, { recursive: true });
  return DuckDBInstance.fromCache(':memory:', config);
}

function removeExpiredQueries() {
  const now = Date.now();
  for (const [key, cached] of queryCache) {
    if (cached.expiresAt <= now) queryCache.delete(key);
  }
  while (queryCache.size > 30) queryCache.delete(queryCache.keys().next().value!);
}
