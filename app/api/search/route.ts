import { getCurrentUser } from '../../../lib/auth';
import { prisma } from '../../../lib/db';
import type { Prisma } from '@prisma/client';
import { approachabilityRank, compareProspects, dataQualityScore, scoreBusiness } from '../../../lib/lead-score';
import {
  createOsmSearchService,
  ExternalBusiness,
  isGenericBusinessName,
  type SearchBounds
} from '../../../lib/osm';
import {
  OvertureSearchArea,
  DEFAULT_OVERTURE_NICHE,
  matchesOvertureSearch,
  planOvertureSearchAreas,
  splitOvertureSearchArea,
  withCityCentersFirst
} from '../../../lib/overture';
import { insideCity, insideState } from '../../../lib/research/city-outline';
import { withoutRepeatedPlaces } from '../../../lib/research/place-identity';
import { expandNicheTerms } from '../../../lib/research/niche-expansion';
import { isApifyGooglePlacesEnabled, searchApifyGooglePlacesByName } from '../../../lib/research/apify-google-places';
import { PAID_LIMIT_MESSAGE, takePaidSearch } from '../../../lib/paid-search';
import { isFsqEnabled, fsqRule, searchFsqByName, searchFsqByNiche } from '../../../lib/fsq-places';
import { addSiteContacts } from '../../../lib/site-contacts';
import { enrichProspectBatch } from '../../../lib/research/search-service';
import { searchOvertureArea as searchProspectArea } from '../../../lib/overture-query';

export const runtime = 'nodejs';
export const maxDuration = 60;

const UNAVAILABLE_MESSAGE = 'Não foi possível consultar a base Overture nesta região agora. Nenhuma lista de outra fonte foi misturada; tente novamente em alguns instantes.';
const RATE_LIMIT_MESSAGE = 'Muitas buscas em pouco tempo. Aguarde um minuto antes de tentar novamente.';
const MAX_SEARCHES_PER_MINUTE = 5;
const MIN_PROGRESSIVE_SEARCH_RESULTS = 5;
const RATE_LIMIT_WINDOW_MS = 60_000;
const SEARCH_FILTER_TTL_MS = 15 * 60_000;
const INITIAL_RESULTS_PER_PAGE = 60;
const MAX_OVERTURE_AREAS_PER_REQUEST = 4;
// The platform kills the request at 60s; answer before that with whatever was found.
const SEARCH_BUDGET_MS = 52_000;
const MAX_AREA_QUERY_MS = 45_000;
const MIN_TIME_FOR_ANOTHER_AREA_MS = 20_000;
const MIN_TIME_FOR_ANOTHER_BATCH_MS = 12_000;
const MAPS_NAME_LOOKUP_MS = 48_000;
const FSQ_LOOKUP_MS = 40_000;
const WEBSITE_CONTACTS_MS = 8_000;
const ENRICHMENT_BATCH_SIZE = 20;
const searchAttemptsByUser = new Map<string, number[]>();
// OpenStreetMap is used only to resolve state/city bounds. Prospect records
// always come from Overture; this route never falls back to OSM business data.
const searchBoundsService = createOsmSearchService();

type SavedSearch = {
  filters: ResearchFilters;
  /** The city's real border; the areas are rectangles that also cover its neighbours. */
  outline?: SearchBounds['outline'];
  /** Set when the whole state is searched: its rectangle also covers the neighbouring states. */
  stateRegion?: string;
  expiresAt: number;
  overtureAreas: OvertureSearchArea[];
  overtureQueue: ExternalBusiness[];
  seenBusinessIds: Set<string>;
  seenBusinesses: ExternalBusiness[];
};

class OvertureUnavailableError extends Error {}

type ResearchFilters = {
  niche: string;
  terms?: string[];
  businessName: string;
  phoneOnly: boolean;
  digitalPresence: boolean;
  minScore: number | null;
  maxScore: number | null;
  includeWorked: boolean;
};

export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user) {
    return Response.json({ error: 'Não autorizado.' }, { status: 401 });
  }

  const { searchParams } = new URL(request.url);
  const searchId = searchParams.get('searchId')?.trim();

  if (searchId) {
    const persistedSearch = await prisma.researchSearchSession.findFirst({
      where: { id: searchId, ownerId: user.id, expiresAt: { gt: new Date() } }
    });
    if (!persistedSearch) return expiredSearchResponse();
    const savedSearch = deserializeSearchState(persistedSearch.state);
    if (!savedSearch) return expiredSearchResponse();

    try {
      const businesses = await consumeOverturePage(savedSearch, user.id);
      const expiresAt = new Date(Date.now() + SEARCH_FILTER_TTL_MS);
      savedSearch.expiresAt = expiresAt.getTime();
      const persisted = await prisma.researchSearchSession.updateMany({
        where: { id: searchId, ownerId: user.id, version: persistedSearch.version, expiresAt: { gt: new Date() } },
        data: { state: serializeSearchState(savedSearch), expiresAt, version: { increment: 1 } }
      });
      if (!persisted.count) return concurrentSearchResponse();
      return Response.json({
        businesses: sortForResearchPage(businesses),
        searchId,
        hasMore: hasMoreOvertureAreas(savedSearch)
      });
    } catch (error) {
      if (error instanceof OvertureUnavailableError) return unavailableResponse();
      throw error;
    }
  }

  const deadline = Date.now() + SEARCH_BUDGET_MS;
  const niche = searchParams.get('niche')?.trim();
  const region = searchParams.get('region')?.trim();
  const city = searchParams.get('city')?.trim() || undefined;
  const national = searchParams.get('national') === 'true';
  const filters = parseResearchFilters(searchParams);

  if ((!niche && !filters?.businessName) || (niche?.length ?? 0) > 80 || !filters || filters.businessName.length > 120 || (!national && !region)) {
    return Response.json(
      { error: 'Informe nicho e região.' },
      { status: 400 }
    );
  }

  if (hasExceededSearchRateLimit(user.id)) {
    return Response.json(
      { error: RATE_LIMIT_MESSAGE },
      { status: 429, headers: { 'Retry-After': '60' } }
    );
  }

  const bounds = await searchBoundsService.resolveSearchBounds(region ?? '', city, national).catch(() => null);
  if (!bounds) {
    return unavailableResponse('Não foi possível localizar os limites dessa região. Confira o estado/cidade e tente novamente.');
  }

  if (!filters.businessName) filters.terms = await expandNicheTerms(filters.niche);

  const overtureSearch: SavedSearch = {
    filters,
    outline: bounds.outline,
    ...(!national && !city ? { stateRegion: region } : {}),
    expiresAt: Date.now() + SEARCH_FILTER_TTL_MS,
    overtureAreas: withCityCentersFirst(planOvertureSearchAreas(bounds, national, region ?? '')),
    overtureQueue: [],
    seenBusinessIds: new Set(),
    seenBusinesses: []
  };

  // A company searched by name comes from the Foursquare open base first: no charge per search and
  // it lists units that a single Maps query leaves out. Google Maps covers it when it finds nothing.
  // A niche uses it too, inside a state or city, so a search is not capped at the few places Maps returns.
  const byNiche = !filters.businessName && !national && fsqRule(filters.niche, filters.terms) !== null;
  if ((filters.businessName || byNiche) && isFsqEnabled()) {
    const onFsq = await searchOnFoursquare(filters, byNiche, national ? null : bounds, region ?? '', user.id);
    if (onFsq?.length) return Response.json({ businesses: sortForResearchPage(onFsq), searchId: crypto.randomUUID(), hasMore: false });
    if (deadline - Date.now() < MIN_TIME_FOR_ANOTHER_AREA_MS) {
      return onFsq
        ? Response.json({ businesses: [], searchId: crypto.randomUUID(), hasMore: false })
        : unavailableResponse('A busca demorou mais do que o esperado. Tente de novo em instantes.');
    }
  }

  // Google Maps drops closed businesses, while the open base keeps their addresses for years, so
  // it is the only source whenever it is configured. Without a state the search covers Brazil.
  if (isApifyGooglePlacesEnabled()) {
    if (!await takePaidSearch('manual')) return Response.json({ error: PAID_LIMIT_MESSAGE }, { status: 429 });
    const onMaps = await searchOnGoogleMaps(filters, city ?? '', region ?? '', bounds, user.id, Math.min(MAPS_NAME_LOOKUP_MS, deadline - Date.now()));
    if (!onMaps) return unavailableResponse('O Google Maps não respondeu agora. Tente de novo em instantes.');
    return Response.json({ businesses: sortForResearchPage(onMaps), searchId: crypto.randomUUID(), hasMore: false });
  }

  try {
    const businesses = await consumeOverturePage(overtureSearch, user.id, deadline);
    const overtureSearchId = crypto.randomUUID();
    if (hasMoreOvertureAreas(overtureSearch)) {
      const expiresAt = new Date(Date.now() + SEARCH_FILTER_TTL_MS);
      overtureSearch.expiresAt = expiresAt.getTime();
      await prisma.researchSearchSession.deleteMany({ where: { expiresAt: { lte: new Date() } } });
      await prisma.researchSearchSession.create({
        data: {
          id: overtureSearchId,
          ownerId: user.id,
          state: serializeSearchState(overtureSearch),
          expiresAt
        }
      });
    }
    return Response.json({
      businesses: sortForResearchPage(businesses),
      searchId: overtureSearchId,
      hasMore: hasMoreOvertureAreas(overtureSearch)
    });
  } catch (error) {
    if (error instanceof OvertureUnavailableError) return unavailableResponse();
    throw error;
  }
}

async function consumeOverturePage(savedSearch: SavedSearch, ownerId: string, deadline = Date.now() + SEARCH_BUDGET_MS) {
  const businesses: ExternalBusiness[] = [];
  let queriedAreas = 0;
  let successfulAreaQueries = 0;
  let failedAreaQueries = 0;
  let timedOutAreaQueries = 0;

  while (
    businesses.length < MIN_PROGRESSIVE_SEARCH_RESULTS
    && businesses.length < INITIAL_RESULTS_PER_PAGE
    && hasMoreOvertureAreas(savedSearch)
  ) {
    if (savedSearch.overtureQueue.length) {
      // Checking official websites is slow, so large queues are verified in batches.
      do {
        const candidates = savedSearch.overtureQueue.splice(0,
          Math.min(ENRICHMENT_BATCH_SIZE, INITIAL_RESULTS_PER_PAGE - businesses.length));
        const verifiedCandidates = await enrichProspectBatch(candidates);
        businesses.push(...await filterBusinessesForResponse(verifiedCandidates, savedSearch.filters, ownerId));
      } while (savedSearch.overtureQueue.length && businesses.length < INITIAL_RESULTS_PER_PAGE
        && deadline - Date.now() > MIN_TIME_FOR_ANOTHER_BATCH_MS);
      continue;
    }

    if (queriedAreas >= MAX_OVERTURE_AREAS_PER_REQUEST) break;
    if (queriedAreas && deadline - Date.now() < MIN_TIME_FOR_ANOTHER_AREA_MS) break;
    const area = savedSearch.overtureAreas.shift();
    if (!area) break;
    queriedAreas += 1;

    try {
      const result = await searchProspectArea(area, {
        niche: savedSearch.filters.niche,
        businessName: savedSearch.filters.businessName,
        terms: savedSearch.filters.terms
      }, Math.max(5_000, Math.min(MAX_AREA_QUERY_MS, deadline - Date.now() - 5_000)));
      successfulAreaQueries += 1;
      const fresh = result.businesses.filter((business) => {
        if (savedSearch.seenBusinessIds.has(business.osmId)) return false;
        savedSearch.seenBusinessIds.add(business.osmId);
        return insideCity(business, savedSearch.outline) && insideState(business, savedSearch.stateRegion);
      });
      // The best documented record of a repeated company is the one that stays.
      const unseen = withoutRepeatedPlaces(sortForResearchPage(fresh), savedSearch.seenBusinesses);
      savedSearch.seenBusinesses.push(...unseen);
      // Keep the whole queue ordered by data quality so each page takes the best-documented
      // companies across every area searched so far, not just the first area returned.
      savedSearch.overtureQueue = sortForResearchPage([...savedSearch.overtureQueue, ...unseen]);
      if (result.hitLimit) {
        const children = splitOvertureSearchArea(area);
        savedSearch.overtureAreas.splice(Math.min(8, savedSearch.overtureAreas.length), 0, ...children);
      }
    } catch (error) {
      failedAreaQueries += 1;
      if (error instanceof Error && error.message.includes('tempo limite')) timedOutAreaQueries += 1;
      console.error('[api/search] Overture area query failed', {
        area,
        error: error instanceof Error
          ? { name: error.name, message: error.message, stack: error.stack }
          : { message: String(error) }
      });
      savedSearch.overtureAreas.unshift(...splitOvertureSearchArea(area));
    }
  }

  // A slow area was split into smaller ones, so "load more" can still find them.
  if (!successfulAreaQueries && failedAreaQueries && !(timedOutAreaQueries && savedSearch.overtureAreas.length)) {
    throw new OvertureUnavailableError();
  }
  return businesses;
}

async function searchOnFoursquare(filters: ResearchFilters, byNiche: boolean, bounds: SearchBounds | null, region: string, ownerId: string) {
  try {
    const state = region.split(',')[1]?.trim().toUpperCase() ?? '';
    const found = byNiche && bounds
      ? await searchFsqByNiche({ niche: filters.niche, terms: filters.terms, bounds, state }, FSQ_LOOKUP_MS)
      : await searchFsqByName({ name: filters.businessName, bounds, state }, FSQ_LOOKUP_MS);
    const places = withoutRepeatedPlaces(sortForResearchPage(found));
    // A niche list can have thousands of companies: the screen reads their sites one page at a time.
    return await filterBusinessesForResponse(byNiche ? places : await addSiteContacts(places, WEBSITE_CONTACTS_MS), filters, ownerId);
  } catch (error) {
    console.error('[api/search] Foursquare lookup failed', {
      error: error instanceof Error ? { name: error.name, message: error.message.slice(0, 300) } : { message: String(error) }
    });
    return null;
  }
}

async function searchOnGoogleMaps(filters: ResearchFilters, city: string, region: string, bounds: SearchBounds, ownerId: string, timeoutMs: number) {
  try {
    const found = await searchApifyGooglePlacesByName({ name: filters.businessName || filters.niche, city, region }, timeoutMs);
    const inCity = found.filter((business) => insideCity(business, bounds.outline));
    return await filterBusinessesForResponse(withoutRepeatedPlaces(sortForResearchPage(inCity)), filters, ownerId);
  } catch (error) {
    console.error('[api/search] Apify lookup failed', {
      error: error instanceof Error ? { name: error.name, message: error.message.slice(0, 300) } : { message: String(error) }
    });
    return null;
  }
}

function hasMoreOvertureAreas(savedSearch: SavedSearch) {
  return savedSearch.overtureQueue.length > 0 || savedSearch.overtureAreas.length > 0;
}

function sortForResearchPage(businesses: ExternalBusiness[]) {
  return [...businesses].sort((first, second) => {
    return compareProspects(first, second)
      || dataQualityScore(second) - dataQualityScore(first)
      || approachabilityRank(first) - approachabilityRank(second)
      || first.name.localeCompare(second.name, 'pt-BR');
  });
}

function serializeSearchState(savedSearch: SavedSearch): Prisma.InputJsonObject {
  return {
    filters: savedSearch.filters,
    ...(savedSearch.outline ? { outline: savedSearch.outline } : {}),
    ...(savedSearch.stateRegion ? { stateRegion: savedSearch.stateRegion } : {}),
    expiresAt: savedSearch.expiresAt,
    overtureAreas: savedSearch.overtureAreas,
    overtureQueue: savedSearch.overtureQueue,
    seenBusinessIds: Array.from(savedSearch.seenBusinessIds),
    seenBusinesses: savedSearch.seenBusinesses
  };
}

function deserializeSearchState(value: Prisma.JsonValue): SavedSearch | null {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return null;
  const state = value as Record<string, unknown>;
  const filters = state.filters as Partial<ResearchFilters> | undefined;
  const expiresAt = state.expiresAt;
  if (!filters || typeof filters.phoneOnly !== 'boolean' || typeof filters.digitalPresence !== 'boolean'
    || typeof filters.includeWorked !== 'boolean' || (filters.minScore !== null && typeof filters.minScore !== 'number')
    || (filters.maxScore !== null && typeof filters.maxScore !== 'number') || typeof expiresAt !== 'number'
    || !Array.isArray(state.overtureAreas) || !Array.isArray(state.overtureQueue)
    || !Array.isArray(state.seenBusinessIds) || !Array.isArray(state.seenBusinesses)) return null;

  return {
    filters: {
      ...filters,
      niche: typeof filters.niche === 'string' ? filters.niche : DEFAULT_OVERTURE_NICHE,
      businessName: typeof filters.businessName === 'string' ? filters.businessName : ''
    } as ResearchFilters,
    ...(state.outline ? { outline: state.outline as SearchBounds['outline'] } : {}),
    ...(typeof state.stateRegion === 'string' ? { stateRegion: state.stateRegion } : {}),
    expiresAt,
    overtureAreas: state.overtureAreas as OvertureSearchArea[],
    overtureQueue: state.overtureQueue as ExternalBusiness[],
    seenBusinessIds: new Set(state.seenBusinessIds.filter((id): id is string => typeof id === 'string')),
    seenBusinesses: state.seenBusinesses as ExternalBusiness[]
  };
}

function expiredSearchResponse() {
  return Response.json(
    { error: 'Sua busca expirou. Inicie uma nova pesquisa para continuar.' },
    { status: 410 }
  );
}

function concurrentSearchResponse() {
  return Response.json(
    { error: 'Outra página desta pesquisa acabou de ser carregada. Tente carregar mais empresas novamente.' },
    { status: 409 }
  );
}

function unavailableResponse(message = UNAVAILABLE_MESSAGE) {
  return Response.json({ error: message }, { status: 503 });
}

async function filterBusinessesForResponse(businesses: ExternalBusiness[], filters: ResearchFilters, ownerId: string) {
  const filteredBusinesses = businesses.filter((business) => hasVerifiableName(business.name)
    && matchesOvertureSearch(business, filters)
    && matchesResearchFilters(business, filters));
  if (!filteredBusinesses.length) return [];

  const dismissedBusinesses = await prisma.researchDismissal.findMany({
    where: { ownerId, osmId: { in: filteredBusinesses.map((business) => business.osmId) } },
    select: { osmId: true }
  });
  const dismissedOsmIds = new Set(dismissedBusinesses.map((dismissal) => dismissal.osmId));
  const visibleBusinesses = filteredBusinesses.filter((business) => !dismissedOsmIds.has(business.osmId));
  if (!visibleBusinesses.length) return [];

  const existingLeads = await prisma.lead.findMany({
    where: { osmId: { in: visibleBusinesses.map((business) => business.osmId) } },
    select: { id: true, osmId: true }
  });
  const leadsByOsmId = new Map(existingLeads.map((lead) => [lead.osmId, lead]));

  return visibleBusinesses.flatMap((business) => {
    const existingLead = leadsByOsmId.get(business.osmId);
    if (existingLead && !filters.includeWorked) return [];
    if (!filters.includeWorked) return [business];
    return [{
      ...business,
      alreadyWorked: Boolean(existingLead),
      crmHref: existingLead ? `/crm?lead=${existingLead.id}` : null
    }];
  });
}

function hasVerifiableName(name: string) {
  const normalized = name.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase();
  return Boolean(normalized)
    && normalized !== 'nome comercial nao informado'
    && normalized !== 'yes'
    && normalized !== 'no'
    && !isGenericBusinessName(name);
}

function parseResearchFilters(searchParams: URLSearchParams): ResearchFilters | null {
  const minScore = parseScore(searchParams.get('minScore'));
  const maxScore = parseScore(searchParams.get('maxScore'));
  if (minScore === undefined || maxScore === undefined || (minScore !== null && maxScore !== null && minScore > maxScore)) {
    return null;
  }
  return {
    niche: searchParams.get('niche')?.trim() || DEFAULT_OVERTURE_NICHE,
    businessName: searchParams.get('businessName')?.trim() ?? '',
    phoneOnly: searchParams.get('phoneOnly') === 'true',
    digitalPresence: searchParams.get('digitalPresence') === 'true',
    minScore,
    maxScore,
    includeWorked: searchParams.get('includeWorked') === 'true'
  };
}

function parseScore(value: string | null) {
  if (value === null || value === '') return null;
  const score = Number(value);
  return Number.isInteger(score) && score >= 0 && score <= 100 ? score : undefined;
}

function matchesResearchFilters(
  business: ExternalBusiness,
  filters: ResearchFilters
) {
  const { score } = scoreBusiness(business);
  return (!filters.phoneOnly || Boolean(business.phone || business.whatsapp))
    && (!filters.digitalPresence || Boolean(business.website || business.instagram))
    && (filters.minScore === null || score >= filters.minScore)
    && (filters.maxScore === null || score <= filters.maxScore);
}

function hasExceededSearchRateLimit(userId: string) {
  const now = Date.now();
  const recentAttempts = (searchAttemptsByUser.get(userId) ?? []).filter(
    (attemptedAt) => attemptedAt > now - RATE_LIMIT_WINDOW_MS
  );

  if (recentAttempts.length >= MAX_SEARCHES_PER_MINUTE) {
    searchAttemptsByUser.set(userId, recentAttempts);
    return true;
  }

  recentAttempts.push(now);
  searchAttemptsByUser.set(userId, recentAttempts);
  return false;
}
