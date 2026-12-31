import { organizationOfCampaign } from '@/lib/organization-of';
import { isPrimaryOrganization, runAsOrganization } from '@/lib/tenant';
import { prisma } from '@/lib/db';
import { sleep } from 'workflow';
import { countVisibleCampaignCandidates, matchesStoredCandidateNiche, filterAvailableCampaignBusinesses, persistCampaignCandidates } from '@/lib/research/candidates';
import { enrichProspectBatch, resolveProspectSearchPlan, splitProspectSearchArea } from '@/lib/research/search-service';
import { searchOvertureArea as searchProspectArea } from '@/lib/overture-query';
import { isFsqEnabled, fsqRule, searchFsqByNiche } from '@/lib/fsq-places';
import { addSiteContacts } from '@/lib/site-contacts';
import { createOsmSearchService } from '@/lib/osm';
import { insideCity, insideState } from '@/lib/research/city-outline';
import { compareProspects, isBigChain } from '@/lib/lead-score';
import { analyzeCandidate, MIN_ADHERENCE } from '@/lib/research/adherence';
import { FSQ_SEARCH_VERSION } from '@/lib/research/preferences';
import { forThisSeller, loadSellerDescription } from '@/lib/research/buyer-profile';
import { getApifyGooglePlacesSearch, isApifyGooglePlacesEnabled, startApifyGooglePlacesSearch } from '@/lib/research/apify-google-places';
import { rotationCitiesAfter, AUTONOMOUS_CAMPAIGN_OWNER_ID, AUTONOMOUS_CITY_AREA_QUERIES, AUTONOMOUS_NATIONAL_AREA_QUERIES, AUTONOMOUS_NATIONAL_BASE_AREA_QUERIES, AUTONOMOUS_NATIONAL_SEARCH_VERSION } from '@/lib/research/autonomous';
import { takePaidSearch } from '@/lib/paid-search';
import { isRoutineKey } from '@/lib/research/daily-plan';
import { describeShortfall, readRecovery, type RecoveryCheckpoint } from '@/lib/research/campaign-recovery';
import { isCityPinned, meetsRequirements, readRequirements, type ContactRequirement } from '@/lib/research/preferences';
import { dataQualityScore } from '@/lib/lead-score';
import { matchesOvertureSearch } from '@/lib/overture';
import { expandNicheTerms } from '@/lib/research/niche-expansion';
import { normalizeSearchTerm, readSearchTerms } from '@/lib/research/niche-terms';
import type { ExternalBusiness } from '@/lib/osm';
import type { OvertureSearchArea } from '@/lib/overture';

type CampaignCheckpoint = RecoveryCheckpoint & {
  areas: OvertureSearchArea[];
  nationalFallbackUsed?: boolean;
  nationalSearchVersion?: number;
  nationalCoverageLimitReached?: boolean;
  nationalAreaFailure?: boolean;
  apifyAttempted?: boolean;
  apifyAttemptedAt?: string;
  apifyCompleted?: boolean;
  apifyRunId?: string;
  /** Google Maps gave no answer. With a run id kept, that same run can still be read. */
  apifyFailed?: boolean;
  openBaseUnavailable?: boolean;
  /** The company had no paid lookup left, so Google Maps was not asked. */
  paidLimitReached?: boolean;
  /** Set only when every city planned for this campaign answered. */
  fsqSearch?: number;
  /** Cities that answered. A failed one is never listed here. */
  fsqCities?: string[];
  fsqRunCities?: number;
  fsqCity?: string;
  fsqAttempts?: number;
  /** Cities given up in this round; a new one asks them again. */
  fsqSkipped?: string[];
  /** Cities that failed and never answered, asked after the others. */
  fsqFailed?: string[];
  /** Cities given up one after the other, with no answer in between. */
  fsqFailStreak?: number;
  fsqUnavailable?: boolean;
  /** The failure was in locating the city, not in Foursquare. */
  geocoderUnavailable?: boolean;
};

const FSQ_MAX_ATTEMPTS = 3;
// This many cities failing in a row is the source being down, not one city.
const FSQ_MAX_FAILED_CITIES = 3;
const FSQ_TIMEOUT_MS = 40_000;
// Keeps one run within the workflow time; the cities left are for a later round.
const FSQ_MAX_CITIES_PER_RUN = 8;
const APIFY_GIVE_UP_AFTER_MS = 20 * 60_000;

export async function prospectingCampaign(campaignId: string) {
  'use workflow';

  while (true) {
    const result = await processProspectingCampaignArea(campaignId);
    if (result.completed) return result;
    if (result.waitingForApify) await sleep('45s');
    if (result.retryingFsq) await sleep('20s');
  }
}

async function processProspectingCampaignArea(campaignId: string) {
  'use step';

  return runAsOrganization(await organizationOfCampaign(campaignId), () => processCampaignArea(campaignId));
}

async function processCampaignArea(campaignId: string): Promise<{ completed: boolean; status: string; waitingForApify?: boolean; retryingFsq?: boolean }> {
  const campaign = await prisma.researchCampaign.findUnique({ where: { id: campaignId } });
  if (!campaign || campaign.status === 'CANCELLED' || campaign.status === 'FAILED') return { completed: true, status: campaign?.status ?? 'MISSING' };
  if (campaign.status === 'COMPLETED') return { completed: true, status: campaign.status };

  // Stored on the campaign so every later step and screen matches companies the same way.
  let terms = readSearchTerms(campaign.criteria);
  if (!terms.length) {
    terms = await expandNicheTerms(campaign.niche);
    if (terms.length) {
      const criteria = campaign.criteria && typeof campaign.criteria === 'object' && !Array.isArray(campaign.criteria) ? campaign.criteria : {};
      await prisma.researchCampaign.updateMany({ where: { id: campaign.id }, data: { criteria: { ...criteria, searchTerms: terms } } });
    }
  }

  const checkpoint = parseCheckpoint(campaign.checkpoint);
  const availableCount = await countVisibleCampaignCandidates(prisma, campaign.id);
  if (availableCount >= campaign.maxCandidates) {
    await prisma.researchCampaign.updateMany({
      where: { id: campaign.id, status: 'RUNNING' },
      data: {
        candidateCount: availableCount,
        status: 'COMPLETED',
        error: null,
        dispatchLeaseUntil: null,
        checkpoint: { ...carriedCheckpoint(checkpoint), areas: [], ...(checkpoint.nationalFallbackUsed ? { nationalFallbackUsed: true } : {}) }
      }
    });
    return { completed: true, status: 'COMPLETED' };
  }

  // The Foursquare open base first: it has no charge and can fill the whole day's list.
  if (isFsqEnabled() && fsqRule(campaign.niche, terms) && checkpoint.fsqSearch !== FSQ_SEARCH_VERSION
    && !checkpoint.fsqUnavailable && (checkpoint.fsqRunCities ?? 0) < FSQ_MAX_CITIES_PER_RUN) {
    const [place, ...later] = remainingFsqCities(campaign, checkpoint);
    if (place) {
      const retry = await processFsqCity(campaign, place, later.length > 0, availableCount, checkpoint, terms);
      return { completed: false, status: 'RUNNING', ...(retry ? { retryingFsq: true } : {}) };
    }
  }

  // With Google Maps configured it is the only source: the open base lists businesses that have
  // already closed. One lookup per campaign, and whatever it brings is the batch.
  if (isApifyGooglePlacesEnabled()) {
    if (!checkpoint.apifyCompleted) {
      const apifyResult = await processApifyCampaignBatch(campaign.id, campaign.checkpointVersion, dailyQuery(campaign.niche, terms), campaign.niche, campaign.city ?? campaign.region, campaign.region, campaign.maxCandidates, availableCount, checkpoint, readRequirements(campaign.criteria), terms,
        campaign.ownerId === AUTONOMOUS_CAMPAIGN_OWNER_ID && isRoutineKey(campaign.idempotencyKey ?? '') ? 'routine' : 'manual');
      return { completed: false, status: 'RUNNING', ...(apifyResult === 'WAITING' ? { waitingForApify: true } : {}) };
    }
    await finishShort(campaign, checkpoint, availableCount);
    return { completed: true, status: 'COMPLETED' };
  }

  if (!checkpoint.areas.length) {
    // A city named in a chat request is never widened to the rest of the country.
    if (!isCityPinned(campaign) && (!checkpoint.nationalFallbackUsed || checkpoint.nationalSearchVersion !== AUTONOMOUS_NATIONAL_SEARCH_VERSION)) {
      let plan;
      try {
        plan = await resolveProspectSearchPlan({
          region: campaign.region,
          national: true,
          maxAreas: AUTONOMOUS_NATIONAL_BASE_AREA_QUERIES
        });
      } catch (error) {
        console.error('[agents/prospecting] Could not prepare national fallback', {
          campaignId,
          error: error instanceof Error ? { name: error.name, message: error.message } : { message: String(error) }
        });
        // Foursquare was already consulted, so the open base being down does not cancel the list.
        if (checkpoint.fsqCities?.length || availableCount) {
          await finishShort(campaign, { ...checkpoint, openBaseUnavailable: true }, availableCount);
          return { completed: true, status: 'COMPLETED' };
        }
        await prisma.researchCampaign.updateMany({
          where: { id: campaign.id, status: 'RUNNING', checkpointVersion: campaign.checkpointVersion },
          data: { status: 'FAILED', error: 'Não foi possível ampliar a pesquisa para outras regiões. A automação tentará retomar na próxima execução.', dispatchLeaseUntil: null }
        });
        return { completed: true, status: 'FAILED' };
      }
      if (plan.areas.length) {
        await prisma.researchCampaign.updateMany({
          where: { id: campaign.id, status: 'RUNNING', checkpointVersion: campaign.checkpointVersion },
          data: {
            checkpoint: {
              ...carriedCheckpoint(checkpoint),
              areas: plan.areas,
              nationalFallbackUsed: true,
              nationalSearchVersion: AUTONOMOUS_NATIONAL_SEARCH_VERSION,
              ...(plan.areaPlanTruncated ? { nationalCoverageLimitReached: true } : {})
            },
            checkpointVersion: { increment: 1 },
            maxAreas: campaign.completedAreas + AUTONOMOUS_NATIONAL_AREA_QUERIES,
            release: plan.release,
            error: null
          }
        });
        return { completed: false, status: 'RUNNING' };
      }
    }

    await finishShort(campaign, checkpoint, availableCount);
    return { completed: true, status: 'COMPLETED' };
  }

  const area = checkpoint.areas[0];
  try {
    const result = await searchProspectArea(area, { niche: campaign.niche, release: campaign.release ?? undefined, terms });
    // The areas are rectangles that also cover the neighbours; the country-wide round has no place to keep to.
    const outline = campaign.city && !checkpoint.nationalFallbackUsed
      ? (await createOsmSearchService().resolveSearchBounds(campaign.region, campaign.city, false).catch(() => null))?.outline : null;
    const stateRegion = campaign.city || checkpoint.nationalFallbackUsed ? null : campaign.region;
    const inPlace = result.businesses.filter((business) => insideCity(business, outline) && insideState(business, stateRegion));
    const remaining = Math.max(0, campaign.maxCandidates - availableCount);
    const nicheMatchedBusinesses = forThisSeller(qualifiedBusinesses(inPlace, campaign.niche, terms), await loadSellerDescription());
    const eligibleBusinesses = await filterAvailableCampaignBusinesses(prisma, campaign.id, nicheMatchedBusinesses);
    const enriched = await enrichProspectBatch(eligibleBusinesses.slice(0, remaining));
    const filtered = enriched.filter((business) => meetsRequirements(business, readRequirements(campaign.criteria))
      && (!campaign.criteria || !readBooleanCriterion(campaign.criteria, 'phoneOnly') || Boolean(business.phone || business.whatsapp))
      && (!campaign.criteria || !readBooleanCriterion(campaign.criteria, 'digitalPresence') || Boolean(business.website || business.instagram)));
    const batch = filtered.slice(0, remaining);
    // Search smaller tiles when the source returned no/sparse results too.
    // Previously, only a full 100-row response was subdivided, so a broad tile
    // with zero matches ended the campaign immediately.
    const projectedCount = availableCount + batch.length;
    const shouldExpand = result.hitLimit || (projectedCount < campaign.maxCandidates && area.depth < 6);
    const areaBudget = checkpoint.nationalFallbackUsed
      ? campaign.maxAreas
      : Math.min(campaign.maxAreas, AUTONOMOUS_CITY_AREA_QUERIES);
    // Keep the original national tiles ahead of subdivisions. Prepending
    // children from sparse early tiles can spend the whole bounded national
    // budget around the first city and never reach the rest of Brazil.
    const queuedAreas = [...checkpoint.areas.slice(1), ...(shouldExpand ? splitProspectSearchArea(area) : [])];
    const remainingAreaBudget = Math.max(0, areaBudget - campaign.completedAreas - 1);
    const nextAreas = queuedAreas.slice(0, remainingAreaBudget);
    const nationalCoverageLimitReached = Boolean(checkpoint.nationalCoverageLimitReached)
      || Boolean(checkpoint.nationalFallbackUsed && queuedAreas.length > nextAreas.length);
    await prisma.$transaction(async (tx) => {
      await persistCampaignCandidates(tx, campaign.id, batch, campaign.release, campaign.niche, terms);
      const candidateCount = await countVisibleCampaignCandidates(tx, campaign.id);
      const exhausted = candidateCount >= campaign.maxCandidates
        || (checkpoint.nationalFallbackUsed && nextAreas.length === 0 && campaign.completedAreas + 1 >= campaign.maxAreas);
      const shortfall = exhausted && candidateCount < campaign.maxCandidates
        ? describeShortfall(campaign, { ...checkpoint, ...(nationalCoverageLimitReached ? { nationalCoverageLimitReached: true } : {}) }, candidateCount) : null;
      await tx.researchCampaign.updateMany({
        where: { id: campaign.id, status: 'RUNNING', checkpointVersion: campaign.checkpointVersion },
        data: {
          checkpoint: {
            ...carriedCheckpoint(checkpoint),
            areas: nextAreas,
            ...(checkpoint.nationalFallbackUsed ? { nationalFallbackUsed: true } : {}),
            ...(checkpoint.nationalSearchVersion ? { nationalSearchVersion: checkpoint.nationalSearchVersion } : {}),
            ...(nationalCoverageLimitReached ? { nationalCoverageLimitReached: true } : {}),
            ...(checkpoint.nationalAreaFailure ? { nationalAreaFailure: true } : {}),
            ...(shortfall ? { shortfall: shortfall.reason } : {})
          },
          checkpointVersion: { increment: 1 },
          completedAreas: { increment: 1 },
          candidateCount,
          status: exhausted ? 'COMPLETED' : 'RUNNING',
          error: shortfall?.message ?? null,
          dispatchLeaseUntil: null
        }
      });
    });

    const latest = await prisma.researchCampaign.findUnique({ where: { id: campaign.id }, select: { status: true } });
    return { completed: latest?.status === 'COMPLETED', status: latest?.status ?? 'MISSING' };
  } catch (error) {
    console.error('[agents/prospecting] Campaign batch failed', {
      campaignId,
      area,
      error: error instanceof Error ? { name: error.name, message: error.message } : { message: String(error) }
    });
    const areaBudget = checkpoint.nationalFallbackUsed
      ? campaign.maxAreas
      : Math.min(campaign.maxAreas, AUTONOMOUS_CITY_AREA_QUERIES);
    const retryAreas = splitProspectSearchArea(area);
    // Retry failed tiles after the already planned coverage so transient
    // failures do not starve later national areas either.
    const queuedAreas = [...checkpoint.areas.slice(1), ...retryAreas];
    const remainingAreaBudget = Math.max(0, areaBudget - campaign.completedAreas - 1);
    const nextAreas = queuedAreas.slice(0, remainingAreaBudget);
    const nationalCoverageLimitReached = Boolean(checkpoint.nationalCoverageLimitReached)
      || Boolean(checkpoint.nationalFallbackUsed && queuedAreas.length > nextAreas.length);
    const nationalAreaFailure = Boolean(checkpoint.nationalAreaFailure)
      || Boolean(checkpoint.nationalFallbackUsed && retryAreas.length === 0);
    const exhausted = Boolean(checkpoint.nationalFallbackUsed && nextAreas.length === 0
      && campaign.completedAreas + 1 >= campaign.maxAreas);
    const shortfall = exhausted ? describeShortfall(campaign, {
      ...checkpoint,
      ...(nationalCoverageLimitReached ? { nationalCoverageLimitReached: true } : {}),
      ...(nationalAreaFailure ? { nationalAreaFailure: true } : {})
    }, availableCount) : null;
    await prisma.researchCampaign.updateMany({
      where: { id: campaign.id, status: 'RUNNING', checkpointVersion: campaign.checkpointVersion },
      data: {
        checkpoint: {
          ...carriedCheckpoint(checkpoint),
          areas: nextAreas,
          ...(checkpoint.nationalFallbackUsed ? { nationalFallbackUsed: true } : {}),
          ...(checkpoint.nationalSearchVersion ? { nationalSearchVersion: checkpoint.nationalSearchVersion } : {}),
          ...(nationalCoverageLimitReached ? { nationalCoverageLimitReached: true } : {}),
          ...(nationalAreaFailure ? { nationalAreaFailure: true } : {}),
          ...(shortfall ? { shortfall: shortfall.reason } : {})
        },
        checkpointVersion: { increment: 1 },
        completedAreas: { increment: 1 },
        candidateCount: availableCount,
        status: exhausted ? 'COMPLETED' : 'RUNNING',
        error: shortfall?.message ?? null,
        dispatchLeaseUntil: null
      }
    });
    return { completed: exhausted, status: exhausted ? 'COMPLETED' : 'RUNNING' };
  }
}

/**
 * Only companies whose Overture/Maps category matches the niche (fit >= 80) reach the daily list,
 * with the best-documented ones (WhatsApp, Instagram, site, phone) first.
 */
const MIN_DAILY_DATA_QUALITY = 6;

function isWellDocumented(business: ExternalBusiness) {
  return dataQualityScore(business) >= MIN_DAILY_DATA_QUALITY;
}

/** Well documented companies, then the ones with at least a phone and an address. */
function belongsToDailyList(business: ExternalBusiness) {
  return isWellDocumented(business) || Boolean((business.phone || business.whatsapp) && business.address);
}

function qualifiedBusinesses(businesses: ExternalBusiness[], niche: string, terms: string[]) {
  return businesses
    .filter((business) => matchesOvertureSearch(business, { niche, terms }))
    .filter((business) => analyzeCandidate({
      niche, terms, source: business.source, name: business.name, category: business.category ?? null, categoryHierarchy: business.categoryHierarchy ?? null,
      address: business.address ?? null, phone: business.phone ?? null, website: business.website ?? null,
      instagram: business.instagram ?? null, whatsapp: business.whatsapp ?? null,
      latitude: business.latitude ?? null, longitude: business.longitude ?? null, status: 'NEW'
    }).fitScore >= MIN_ADHERENCE)
    // Well documented companies come first (they score higher); a phone and an address still make a short list.
    .filter(belongsToDailyList)
    .sort((first, second) => dataQualityScore(second) - dataQualityScore(first));
}

/** Google repeats the same top places for the same words, so each day asks with another synonym. */
function dailyQuery(niche: string, terms: string[]) {
  const queries = [niche, ...terms];
  return queries[Math.floor(Date.now() / 86_400_000) % queries.length];
}

function parseCheckpoint(value: unknown): CampaignCheckpoint {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return { areas: [] };
  const parsed = value as {
    areas?: unknown;
    nationalFallbackUsed?: unknown;
    nationalSearchVersion?: unknown;
    nationalCoverageLimitReached?: unknown;
    nationalAreaFailure?: unknown;
    apifyAttempted?: unknown;
    apifyAttemptedAt?: unknown;
    apifyCompleted?: unknown;
    apifyRunId?: unknown;
    fsqSearch?: unknown;
    fsqCities?: unknown;
    fsqRunCities?: unknown;
    fsqCity?: unknown;
    fsqAttempts?: unknown;
    fsqSkipped?: unknown;
    fsqFailed?: unknown;
    fsqFailStreak?: unknown;
    openBaseUnavailable?: unknown;
    fsqUnavailable?: unknown;
    geocoderUnavailable?: unknown;
    apifyFailed?: unknown;
    paidLimitReached?: unknown;
  };
  return {
    areas: Array.isArray(parsed.areas) ? parsed.areas as OvertureSearchArea[] : [],
    ...(parsed.nationalFallbackUsed === true ? { nationalFallbackUsed: true } : {}),
    ...(typeof parsed.nationalSearchVersion === 'number' ? { nationalSearchVersion: parsed.nationalSearchVersion } : {}),
    ...(parsed.nationalCoverageLimitReached === true ? { nationalCoverageLimitReached: true } : {}),
    ...(parsed.nationalAreaFailure === true ? { nationalAreaFailure: true } : {}),
    ...(parsed.apifyAttempted === true ? { apifyAttempted: true } : {}),
    ...(typeof parsed.apifyAttemptedAt === 'string' ? { apifyAttemptedAt: parsed.apifyAttemptedAt } : {}),
    ...(parsed.apifyCompleted === true ? { apifyCompleted: true } : {}),
    ...(typeof parsed.apifyRunId === 'string' ? { apifyRunId: parsed.apifyRunId } : {}),
    ...(typeof parsed.fsqSearch === 'number' ? { fsqSearch: parsed.fsqSearch } : {}),
    ...(Array.isArray(parsed.fsqCities) ? { fsqCities: parsed.fsqCities.filter((city): city is string => typeof city === 'string') } : {}),
    ...(Array.isArray(parsed.fsqSkipped) ? { fsqSkipped: parsed.fsqSkipped.filter((city): city is string => typeof city === 'string') } : {}),
    ...(Array.isArray(parsed.fsqFailed) ? { fsqFailed: parsed.fsqFailed.filter((city): city is string => typeof city === 'string') } : {}),
    ...(typeof parsed.fsqFailStreak === 'number' ? { fsqFailStreak: parsed.fsqFailStreak } : {}),
    ...(parsed.openBaseUnavailable === true ? { openBaseUnavailable: true } : {}),
    ...(typeof parsed.fsqRunCities === 'number' ? { fsqRunCities: parsed.fsqRunCities } : {}),
    ...(typeof parsed.fsqCity === 'string' ? { fsqCity: parsed.fsqCity } : {}),
    ...(typeof parsed.fsqAttempts === 'number' ? { fsqAttempts: parsed.fsqAttempts } : {}),
    ...(parsed.fsqUnavailable === true ? { fsqUnavailable: true } : {}),
    ...(parsed.geocoderUnavailable === true ? { geocoderUnavailable: true } : {}),
    ...(parsed.apifyFailed === true ? { apifyFailed: true } : {}),
    ...(parsed.paidLimitReached === true ? { paidLimitReached: true } : {}),
    ...readRecovery(value)
  };
}

type FsqCampaign = {
  id: string; ownerId?: string; niche: string; region: string; city: string | null; maxCandidates: number;
  checkpointVersion: number; criteria: unknown; idempotencyKey?: string | null;
};
type SearchCity = { key: string; city: string | null; region: string; state: string };

/** The day's city, then the other cities the company chose, then the national rotation. */
function remainingFsqCities(campaign: FsqCampaign, checkpoint: CampaignCheckpoint): SearchCity[] {
  const place = (city: string | null, region: string): SearchCity => {
    const state = region.split(',')[1]?.trim().toUpperCase() ?? '';
    return { key: normalizeSearchTerm(`${city ?? region}, ${state}`), city, region, state };
  };
  const cities = [place(campaign.city, campaign.region)];
  // Only the daily research moves on: a search typed by hand and a chat request with a city stay put.
  if (readBooleanCriterion(campaign.criteria, 'automatic') && !isCityPinned(campaign)) {
    const chosen = (campaign.criteria as { otherCities?: Array<{ city: string; state: string }> }).otherCities ?? [];
    for (const { city, state } of [...chosen, ...rotationCitiesAfter(campaign.city ?? '')]) cities.push(place(city, `${city}, ${state}`));
  }
  const done = new Set([...checkpoint.fsqCities ?? [], ...checkpoint.fsqSkipped ?? []]);
  const failed = new Set(checkpoint.fsqFailed);
  return cities.filter(({ key }, index) => !done.has(key) && cities.findIndex((other) => other.key === key) === index)
    .sort((first, second) => Number(failed.has(first.key)) - Number(failed.has(second.key)));
}

/** One attempt on one city, so the waits between attempts stay in the workflow. */
async function processFsqCity(
  campaign: FsqCampaign,
  place: SearchCity,
  hasLaterCity: boolean,
  availableCount: number,
  checkpoint: CampaignCheckpoint,
  terms: string[]
) {
  const { fsqCity, fsqAttempts, fsqFailStreak, ...kept } = checkpoint;
  let found: ExternalBusiness[] = [];
  let located = false;
  try {
    const bounds = await createOsmSearchService().resolveSearchBounds(place.region, place.city ?? undefined, false).catch((error) => {
      // A city the map does not know has nothing to search; the next ones still do.
      if (error instanceof Error && error.name === 'OsmPlaceNotFoundError') return null;
      throw error;
    });
    located = true;
    if (bounds) found = await searchFsqByNiche({ niche: campaign.niche, terms, bounds, state: place.state }, FSQ_TIMEOUT_MS);
  } catch (error) {
    console.error('[agents/prospecting] City search failed', {
      step: located ? 'foursquare' : 'geocoder',
      campaignId: campaign.id, city: place.key, error: error instanceof Error ? { name: error.name, message: error.message.slice(0, 300) } : { message: String(error) }
    });
    const attempts = (fsqCity === place.key ? fsqAttempts ?? 0 : 0) + 1;
    const skipped = attempts >= FSQ_MAX_ATTEMPTS;
    const streak = (fsqFailStreak ?? 0) + Number(skipped);
    // The other sources still run for what is missing.
    const unavailable = skipped && (streak >= FSQ_MAX_FAILED_CITIES || (!hasLaterCity && !kept.fsqCities?.length));
    await prisma.researchCampaign.updateMany({
      where: { id: campaign.id, status: 'RUNNING', checkpointVersion: campaign.checkpointVersion },
      data: {
        checkpoint: {
          ...kept,
          ...(streak ? { fsqFailStreak: streak } : {}),
          ...(skipped ? {
            fsqSkipped: [...(kept.fsqSkipped ?? []), place.key],
            fsqFailed: [...(kept.fsqFailed ?? []).filter((key) => key !== place.key), place.key],
            fsqRunCities: (kept.fsqRunCities ?? 0) + 1
          } : { fsqCity: place.key, fsqAttempts: attempts }),
          ...(unavailable ? { fsqUnavailable: true, ...(located ? {} : { geocoderUnavailable: true }) } : {})
        },
        checkpointVersion: { increment: 1 }
      }
    });
    return !skipped;
  }

  // A company already suggested on an earlier day is not suggested again.
  const seen = new Set((await prisma.prospectCandidate.findMany({
    where: { source: 'Foursquare', externalId: { in: found.map((business) => business.osmId) } }, select: { externalId: true }
  })).map(({ externalId }) => externalId));
  const require = readRequirements(campaign.criteria);
  const fresh = forThisSeller(found, await loadSellerDescription())
    .filter((business) => !seen.has(business.osmId) && meetsRequirements(business, require)
      && matchesStoredCandidateNiche({ name: business.name, category: business.category ?? null, source: business.source, address: business.address }, campaign.niche, terms)
      && belongsToDailyList(business))
    .sort((first, second) => Number(isBigChain(first.name)) - Number(isBigChain(second.name))
      || Number(isWellDocumented(second)) - Number(isWellDocumented(first))
      || compareProspects(first, second));
  const eligible = await filterAvailableCampaignBusinesses(prisma, campaign.id, fresh);
  const batch = await addSiteContacts(eligible.slice(0, Math.max(0, campaign.maxCandidates - availableCount)), 8_000);

  await prisma.$transaction(async (tx) => {
    await persistCampaignCandidates(tx, campaign.id, batch, null, campaign.niche, terms);
    const candidateCount = await countVisibleCampaignCandidates(tx, campaign.id);
    const filled = candidateCount >= campaign.maxCandidates;
    const saved = await tx.researchCampaign.updateMany({
      where: { id: campaign.id, status: 'RUNNING', checkpointVersion: campaign.checkpointVersion },
      data: {
        checkpoint: {
          ...kept,
          fsqCities: [...(kept.fsqCities ?? []), place.key],
          fsqRunCities: (kept.fsqRunCities ?? 0) + 1,
          ...(kept.fsqFailed ? { fsqFailed: kept.fsqFailed.filter((key) => key !== place.key) } : {}),
          ...(hasLaterCity || kept.fsqSkipped?.length ? {} : { fsqSearch: FSQ_SEARCH_VERSION })
        },
        checkpointVersion: { increment: 1 },
        candidateCount,
        status: filled ? 'COMPLETED' : 'RUNNING',
        error: null,
        ...(filled ? { dispatchLeaseUntil: null } : {})
      }
    });
    if (!saved.count) throw new Error('A campanha mudou durante a gravação dos resultados Foursquare.');
  });
  return false;
}

async function processApifyCampaignBatch(
  campaignId: string,
  checkpointVersion: number,
  query: string,
  niche: string,
  city: string,
  region: string,
  maxCandidates: number,
  availableCount: number,
  checkpoint: CampaignCheckpoint,
  require: ContactRequirement[],
  terms: string[],
  bucket: 'manual' | 'routine'
): Promise<'CONTINUE' | 'WAITING' | 'SAVED'> {
  if (!checkpoint.apifyAttempted) {
    const reserved = await prisma.researchCampaign.updateMany({
      where: { id: campaignId, status: 'RUNNING', checkpointVersion },
      data: {
        checkpoint: { ...checkpoint, apifyAttempted: true, apifyAttemptedAt: new Date().toISOString() },
        checkpointVersion: { increment: 1 }
      }
    });
    if (!reserved.count) return 'WAITING';
    if (!await takePaidSearch(bucket)) {
      await prisma.researchCampaign.updateMany({
        where: { id: campaignId, status: 'RUNNING', checkpointVersion: checkpointVersion + 1 },
        data: { checkpoint: { ...checkpoint, apifyAttempted: true, apifyCompleted: true, paidLimitReached: true }, checkpointVersion: { increment: 1 } }
      });
      return 'CONTINUE';
    }

    try {
      const run = await startApifyGooglePlacesSearch({ niche: query, city, region, maxPlaces: Math.min(20, 2 * (maxCandidates - availableCount)) });
      const current = await prisma.researchCampaign.findUnique({ where: { id: campaignId } });
      if (!current || current.status !== 'RUNNING') return 'CONTINUE';
      const latestCheckpoint = parseCheckpoint(current.checkpoint);
      await prisma.researchCampaign.updateMany({
        where: { id: campaignId, status: 'RUNNING', checkpointVersion: current.checkpointVersion },
        data: {
          checkpoint: { ...latestCheckpoint, apifyAttempted: true, apifyRunId: run.runId },
          checkpointVersion: { increment: 1 }
        }
      });
      return 'WAITING';
    } catch (error) {
      console.error('[agents/prospecting] Apify search could not start.', {
        campaignId,
        error: error instanceof Error ? { name: error.name, message: error.message } : { message: String(error) }
      });
      await giveUpOnApify(campaignId);
      return 'CONTINUE';
    }
  }

  if (!checkpoint.apifyRunId) {
    const attemptedAt = checkpoint.apifyAttemptedAt ? Date.parse(checkpoint.apifyAttemptedAt) : Number.NaN;
    if (Number.isFinite(attemptedAt) && Date.now() - attemptedAt < 2 * 60_000) return 'WAITING';
    // A lost API response must not trigger a second potentially billable actor run.
    await giveUpOnApify(campaignId);
    return 'CONTINUE';
  }

  let result: Awaited<ReturnType<typeof getApifyGooglePlacesSearch>> | null = null;
  try {
    result = await getApifyGooglePlacesSearch(checkpoint.apifyRunId, { city, region });
  } catch (error) {
    console.error('[agents/prospecting] Apify result could not be read', {
      campaignId, error: error instanceof Error ? { name: error.name, message: error.message.slice(0, 300) } : { message: String(error) }
    });
  }
  if (!result || ['RUNNING', 'READY', 'TIMING-OUT', 'ABORTING'].includes(result.status)) {
    const attemptedAt = checkpoint.apifyAttemptedAt ? Date.parse(checkpoint.apifyAttemptedAt) : Number.NaN;
    if (!(Date.now() - attemptedAt >= APIFY_GIVE_UP_AFTER_MS)) return 'WAITING';
    // The run id stays, so a later round can still read what was paid for.
    await giveUpOnApify(campaignId);
    return 'CONTINUE';
  }

  const current = await prisma.researchCampaign.findUnique({ where: { id: campaignId } });
  if (!current || current.status !== 'RUNNING') return 'CONTINUE';
  const latestCheckpoint = parseCheckpoint(current.checkpoint);
  const remaining = Math.max(0, maxCandidates - availableCount);
  const eligible = result.status === 'SUCCEEDED'
    ? await filterAvailableCampaignBusinesses(prisma, campaignId, forThisSeller(qualifiedBusinesses(result.businesses, niche, terms), await loadSellerDescription()).filter((business) => meetsRequirements(business, require)))
    : [];
  const batch = eligible.slice(0, remaining);
  const { apifyRunId, ...withoutRun } = latestCheckpoint;

  await prisma.$transaction(async (tx) => {
    await persistCampaignCandidates(tx, campaignId, batch, null, niche, terms);
    const candidateCount = await countVisibleCampaignCandidates(tx, campaignId);
    const exhausted = candidateCount >= current.maxCandidates;
    const saved = await tx.researchCampaign.updateMany({
      where: { id: campaignId, status: 'RUNNING', checkpointVersion: current.checkpointVersion },
      data: {
        // A run that failed has nothing left to read.
        checkpoint: { ...withoutRun, apifyAttempted: true, apifyCompleted: true, ...(result.status === 'SUCCEEDED' ? { apifyRunId } : { apifyFailed: true }) },
        checkpointVersion: { increment: 1 },
        candidateCount,
        status: exhausted ? 'COMPLETED' : 'RUNNING',
        error: null,
        dispatchLeaseUntil: exhausted ? null : current.dispatchLeaseUntil
      }
    });
    if (!saved.count) throw new Error('A campanha mudou durante a gravação dos resultados Apify.');
  });

  return batch.length ? 'SAVED' : 'CONTINUE';
}

async function giveUpOnApify(campaignId: string) {
  const current = await prisma.researchCampaign.findUnique({ where: { id: campaignId } });
  if (!current || current.status !== 'RUNNING') return;
  const checkpoint = parseCheckpoint(current.checkpoint);
  await prisma.researchCampaign.updateMany({
    where: { id: campaignId, status: 'RUNNING', checkpointVersion: current.checkpointVersion },
    data: {
      checkpoint: { ...checkpoint, apifyAttempted: true, apifyCompleted: true, apifyFailed: true },
      checkpointVersion: { increment: 1 }
    }
  });
}

function readBooleanCriterion(value: unknown, key: string) {
  return Boolean(value && typeof value === 'object' && (value as Record<string, unknown>)[key] === true);
}

function carriedCheckpoint(checkpoint: CampaignCheckpoint) {
  return {
    ...(checkpoint.apifyAttempted ? { apifyAttempted: true } : {}),
    ...(checkpoint.apifyAttemptedAt ? { apifyAttemptedAt: checkpoint.apifyAttemptedAt } : {}),
    ...(checkpoint.apifyCompleted ? { apifyCompleted: true } : {}),
    ...(checkpoint.apifyRunId ? { apifyRunId: checkpoint.apifyRunId } : {}),
    ...(checkpoint.fsqSearch ? { fsqSearch: checkpoint.fsqSearch } : {}),
    ...(checkpoint.fsqCities ? { fsqCities: checkpoint.fsqCities } : {}),
    ...(checkpoint.fsqRunCities ? { fsqRunCities: checkpoint.fsqRunCities } : {}),
    ...(checkpoint.fsqCity ? { fsqCity: checkpoint.fsqCity } : {}),
    ...(checkpoint.fsqAttempts ? { fsqAttempts: checkpoint.fsqAttempts } : {}),
    ...(checkpoint.fsqSkipped ? { fsqSkipped: checkpoint.fsqSkipped } : {}),
    ...(checkpoint.fsqFailed ? { fsqFailed: checkpoint.fsqFailed } : {}),
    ...(checkpoint.fsqFailStreak ? { fsqFailStreak: checkpoint.fsqFailStreak } : {}),
    ...(checkpoint.openBaseUnavailable ? { openBaseUnavailable: true } : {}),
    ...(checkpoint.fsqUnavailable ? { fsqUnavailable: true } : {}),
    ...(checkpoint.geocoderUnavailable ? { geocoderUnavailable: true } : {}),
    ...(checkpoint.apifyFailed ? { apifyFailed: true } : {}),
    ...(checkpoint.paidLimitReached ? { paidLimitReached: true } : {}),
    ...readRecovery(checkpoint)
  };
}

/** Ends a run that did not fill the list, keeping the reason the screen shows. */
async function finishShort(campaign: FsqCampaign, checkpoint: CampaignCheckpoint, availableCount: number) {
  const { reason, message } = describeShortfall(campaign, checkpoint, availableCount);
  await prisma.researchCampaign.updateMany({
    where: { id: campaign.id, status: 'RUNNING', checkpointVersion: campaign.checkpointVersion },
    data: {
      candidateCount: availableCount,
      status: 'COMPLETED',
      error: message,
      dispatchLeaseUntil: null,
      checkpoint: {
        ...carriedCheckpoint(checkpoint),
        areas: [],
        shortfall: reason,
        ...(checkpoint.nationalFallbackUsed ? { nationalFallbackUsed: true } : {}),
        ...(checkpoint.nationalSearchVersion ? { nationalSearchVersion: checkpoint.nationalSearchVersion } : {}),
        ...(checkpoint.nationalCoverageLimitReached ? { nationalCoverageLimitReached: true } : {}),
        ...(checkpoint.nationalAreaFailure ? { nationalAreaFailure: true } : {})
      }
    }
  });
}
