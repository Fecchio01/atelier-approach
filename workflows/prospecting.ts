import { organizationOfCampaign } from '@/lib/organization-of';
import { isPrimaryOrganization, runAsOrganization } from '@/lib/tenant';
import { prisma } from '@/lib/db';
import { sleep } from 'workflow';
import { countVisibleCampaignCandidates, matchesStoredCandidateNiche, filterAvailableCampaignBusinesses, persistCampaignCandidates } from '@/lib/research/candidates';
import { enrichProspectBatch, resolveProspectSearchPlan, splitProspectSearchArea } from '@/lib/research/search-service';
import { searchOvertureArea as searchProspectArea } from '@/lib/overture-query';
import { isFsqEnabled, nicheRule, searchFsqByNiche } from '@/lib/fsq-places';
import { addSiteContacts } from '@/lib/site-contacts';
import { createOsmSearchService } from '@/lib/osm';
import { compareProspects } from '@/lib/lead-score';
import { analyzeCandidate, MIN_ADHERENCE } from '@/lib/research/adherence';
import { FSQ_SEARCH_VERSION } from '@/lib/research/preferences';
import { forThisSeller, loadSellerDescription } from '@/lib/research/buyer-profile';
import { getApifyGooglePlacesSearch, isApifyGooglePlacesEnabled, startApifyGooglePlacesSearch } from '@/lib/research/apify-google-places';
import { AUTONOMOUS_CITY_AREA_QUERIES, AUTONOMOUS_NATIONAL_AREA_QUERIES, AUTONOMOUS_NATIONAL_BASE_AREA_QUERIES, AUTONOMOUS_NATIONAL_SEARCH_VERSION } from '@/lib/research/autonomous';
import { isCityLocked, meetsRequirements, readRequirements, type ContactRequirement } from '@/lib/research/preferences';
import { dataQualityScore } from '@/lib/lead-score';
import { matchesOvertureSearch } from '@/lib/overture';
import { expandNicheTerms } from '@/lib/research/niche-expansion';
import { readSearchTerms } from '@/lib/research/niche-terms';
import type { ExternalBusiness } from '@/lib/osm';
import type { OvertureSearchArea } from '@/lib/overture';

type CampaignCheckpoint = {
  areas: OvertureSearchArea[];
  nationalFallbackUsed?: boolean;
  nationalSearchVersion?: number;
  nationalCoverageLimitReached?: boolean;
  nationalAreaFailure?: boolean;
  apifyAttempted?: boolean;
  apifyAttemptedAt?: string;
  apifyCompleted?: boolean;
  apifyRunId?: string;
  fsqSearch?: number;
};

export async function prospectingCampaign(campaignId: string) {
  'use workflow';

  while (true) {
    const result = await processProspectingCampaignArea(campaignId);
    if (result.completed) return result;
    if (result.waitingForApify) await sleep('45s');
  }
}

async function processProspectingCampaignArea(campaignId: string) {
  'use step';

  return runAsOrganization(await organizationOfCampaign(campaignId), () => processCampaignArea(campaignId));
}

async function processCampaignArea(campaignId: string) {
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
        checkpoint: { areas: [], ...(checkpoint.nationalFallbackUsed ? { nationalFallbackUsed: true } : {}) }
      }
    });
    return { completed: true, status: 'COMPLETED' };
  }

  // The Foursquare open base first: it has no charge and can fill the whole day's list.
  if (isFsqEnabled() && nicheRule(campaign.niche) && checkpoint.fsqSearch !== FSQ_SEARCH_VERSION) {
    await processFsqCampaignBatch(campaign, availableCount, checkpoint, terms);
    return { completed: false, status: 'RUNNING' };
  }

  // With Google Maps configured it is the only source: the open base lists businesses that have
  // already closed. One lookup per campaign, and whatever it brings is the batch.
  if (isApifyGooglePlacesEnabled()) {
    if (!checkpoint.apifyCompleted) {
      const apifyResult = await processApifyCampaignBatch(campaign.id, campaign.checkpointVersion, dailyQuery(campaign.niche, terms), campaign.niche, campaign.city ?? campaign.region, campaign.region, campaign.maxCandidates, availableCount, checkpoint, readRequirements(campaign.criteria), terms);
      return { completed: false, status: 'RUNNING', ...(apifyResult === 'WAITING' ? { waitingForApify: true } : {}) };
    }
    await prisma.researchCampaign.updateMany({
      where: { id: campaign.id, status: 'RUNNING', checkpointVersion: campaign.checkpointVersion },
      data: {
        candidateCount: availableCount,
        status: 'COMPLETED',
        // The screens treat messages starting with "O Darwin consultou" as a final shortfall.
        error: availableCount ? null : 'O Darwin consultou o Google Maps e não encontrou empresas novas para este nicho nesta cidade.',
        dispatchLeaseUntil: null,
        checkpoint: { ...apifyCheckpoint(checkpoint), areas: [] }
      }
    });
    return { completed: true, status: 'COMPLETED' };
  }

  if (!checkpoint.areas.length) {
    // A city chosen by the user is never widened to the rest of the country.
    if (!isCityLocked(campaign.criteria) && (!checkpoint.nationalFallbackUsed || checkpoint.nationalSearchVersion !== AUTONOMOUS_NATIONAL_SEARCH_VERSION)) {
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
              ...apifyCheckpoint(checkpoint),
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

    await prisma.researchCampaign.updateMany({
      where: { id: campaign.id, status: 'RUNNING', checkpointVersion: campaign.checkpointVersion },
      data: {
        candidateCount: availableCount,
        status: 'COMPLETED',
        error: campaignSearchShortfallMessage(availableCount, campaign.maxCandidates, checkpoint),
        dispatchLeaseUntil: null,
        checkpoint: {
          ...apifyCheckpoint(checkpoint),
          areas: [],
          ...(checkpoint.nationalFallbackUsed ? { nationalFallbackUsed: true } : {}),
          ...(checkpoint.nationalSearchVersion ? { nationalSearchVersion: checkpoint.nationalSearchVersion } : {}),
          ...(checkpoint.nationalCoverageLimitReached ? { nationalCoverageLimitReached: true } : {}),
          ...(checkpoint.nationalAreaFailure ? { nationalAreaFailure: true } : {})
        }
      }
    });
    return { completed: true, status: 'COMPLETED' };
  }

  const area = checkpoint.areas[0];
  try {
    const result = await searchProspectArea(area, { niche: campaign.niche, release: campaign.release ?? undefined, terms });
    const remaining = Math.max(0, campaign.maxCandidates - availableCount);
    const nicheMatchedBusinesses = forThisSeller(qualifiedBusinesses(result.businesses, campaign.niche, terms), await loadSellerDescription());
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
      await tx.researchCampaign.updateMany({
        where: { id: campaign.id, status: 'RUNNING', checkpointVersion: campaign.checkpointVersion },
        data: {
          checkpoint: {
            ...apifyCheckpoint(checkpoint),
            areas: nextAreas,
            ...(checkpoint.nationalFallbackUsed ? { nationalFallbackUsed: true } : {}),
            ...(checkpoint.nationalSearchVersion ? { nationalSearchVersion: checkpoint.nationalSearchVersion } : {}),
            ...(nationalCoverageLimitReached ? { nationalCoverageLimitReached: true } : {}),
            ...(checkpoint.nationalAreaFailure ? { nationalAreaFailure: true } : {})
          },
          checkpointVersion: { increment: 1 },
          completedAreas: { increment: 1 },
          candidateCount,
          status: exhausted ? 'COMPLETED' : 'RUNNING',
          error: exhausted && candidateCount < campaign.maxCandidates
            ? campaignSearchShortfallMessage(candidateCount, campaign.maxCandidates, {
              ...checkpoint,
              ...(nationalCoverageLimitReached ? { nationalCoverageLimitReached: true } : {})
            })
            : null,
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
    await prisma.researchCampaign.updateMany({
      where: { id: campaign.id, status: 'RUNNING', checkpointVersion: campaign.checkpointVersion },
      data: {
        checkpoint: {
          ...apifyCheckpoint(checkpoint),
          areas: nextAreas,
          ...(checkpoint.nationalFallbackUsed ? { nationalFallbackUsed: true } : {}),
          ...(checkpoint.nationalSearchVersion ? { nationalSearchVersion: checkpoint.nationalSearchVersion } : {}),
          ...(nationalCoverageLimitReached ? { nationalCoverageLimitReached: true } : {}),
          ...(nationalAreaFailure ? { nationalAreaFailure: true } : {})
        },
        checkpointVersion: { increment: 1 },
        completedAreas: { increment: 1 },
        candidateCount: availableCount,
        status: exhausted ? 'COMPLETED' : 'RUNNING',
        error: exhausted
          ? campaignSearchShortfallMessage(availableCount, campaign.maxCandidates, {
            ...checkpoint,
            ...(nationalCoverageLimitReached ? { nationalCoverageLimitReached: true } : {}),
            ...(nationalAreaFailure ? { nationalAreaFailure: true } : {})
          })
          : null,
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

function qualifiedBusinesses(businesses: ExternalBusiness[], niche: string, terms: string[]) {
  return businesses
    .filter((business) => matchesOvertureSearch(business, { niche, terms }))
    .filter((business) => analyzeCandidate({
      niche, terms, source: business.source, name: business.name, category: business.category ?? null, categoryHierarchy: business.categoryHierarchy ?? null,
      address: business.address ?? null, phone: business.phone ?? null, website: business.website ?? null,
      instagram: business.instagram ?? null, whatsapp: business.whatsapp ?? null,
      latitude: business.latitude ?? null, longitude: business.longitude ?? null, status: 'NEW'
    }).fitScore >= MIN_ADHERENCE)
    // A company worth a daily slot has a phone, an address and a site or Instagram (score >= 6).
    .filter((business) => dataQualityScore(business) >= MIN_DAILY_DATA_QUALITY)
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
    ...(typeof parsed.fsqSearch === 'number' ? { fsqSearch: parsed.fsqSearch } : {})
  };
}

async function processFsqCampaignBatch(
  campaign: { id: string; niche: string; region: string; city: string | null; maxCandidates: number; checkpointVersion: number; criteria: unknown },
  availableCount: number,
  checkpoint: CampaignCheckpoint,
  terms: string[]
) {
  let batch: ExternalBusiness[] = [];
  try {
    const bounds = await createOsmSearchService().resolveSearchBounds(campaign.region, campaign.city ?? undefined, false);
    if (bounds) {
      const state = campaign.region.split(',')[1]?.trim().toUpperCase() ?? '';
      const found = await searchFsqByNiche({ niche: campaign.niche, bounds, state, limit: 400 }, 30_000);
      // A company already suggested on an earlier day is not suggested again.
      const seen = new Set((await prisma.prospectCandidate.findMany({
        where: { source: 'Foursquare', externalId: { in: found.map((business) => business.osmId) } }, select: { externalId: true }
      })).map(({ externalId }) => externalId));
      const require = readRequirements(campaign.criteria);
      const fresh = forThisSeller(found, await loadSellerDescription())
        .filter((business) => !seen.has(business.osmId) && meetsRequirements(business, require)
          && matchesStoredCandidateNiche({ name: business.name, category: business.category ?? null, source: business.source, address: business.address }, campaign.niche, terms))
        .sort(compareProspects);
      const eligible = await filterAvailableCampaignBusinesses(prisma, campaign.id, fresh);
      batch = await addSiteContacts(eligible.slice(0, Math.max(0, campaign.maxCandidates - availableCount)), 8_000);
    }
  } catch (error) {
    // The other sources still run for what is missing.
    console.error('[agents/prospecting] Foursquare search failed', {
      campaignId: campaign.id, error: error instanceof Error ? { name: error.name, message: error.message.slice(0, 300) } : { message: String(error) }
    });
  }

  await prisma.$transaction(async (tx) => {
    await persistCampaignCandidates(tx, campaign.id, batch, null, campaign.niche, terms);
    const candidateCount = await countVisibleCampaignCandidates(tx, campaign.id);
    const filled = candidateCount >= campaign.maxCandidates;
    const saved = await tx.researchCampaign.updateMany({
      where: { id: campaign.id, status: 'RUNNING', checkpointVersion: campaign.checkpointVersion },
      data: {
        checkpoint: { ...checkpoint, fsqSearch: FSQ_SEARCH_VERSION },
        checkpointVersion: { increment: 1 },
        candidateCount,
        status: filled ? 'COMPLETED' : 'RUNNING',
        error: null,
        ...(filled ? { dispatchLeaseUntil: null } : {})
      }
    });
    if (!saved.count) throw new Error('A campanha mudou durante a gravação dos resultados Foursquare.');
  });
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
  terms: string[]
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

    try {
      const run = await startApifyGooglePlacesSearch({ niche: query, city, region, maxPlaces: maxCandidates });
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
      await completeApifyAttempt(campaignId);
      return 'CONTINUE';
    }
  }

  if (!checkpoint.apifyRunId) {
    const attemptedAt = checkpoint.apifyAttemptedAt ? Date.parse(checkpoint.apifyAttemptedAt) : Number.NaN;
    if (Number.isFinite(attemptedAt) && Date.now() - attemptedAt < 2 * 60_000) return 'WAITING';
    // A lost API response must not trigger a second potentially billable actor run.
    await completeApifyAttempt(campaignId);
    return 'CONTINUE';
  }

  const result = await getApifyGooglePlacesSearch(checkpoint.apifyRunId, { city, region });
  if (['RUNNING', 'READY', 'TIMING-OUT', 'ABORTING'].includes(result.status)) return 'WAITING';

  const current = await prisma.researchCampaign.findUnique({ where: { id: campaignId } });
  if (!current || current.status !== 'RUNNING') return 'CONTINUE';
  const latestCheckpoint = parseCheckpoint(current.checkpoint);
  const remaining = Math.max(0, maxCandidates - availableCount);
  const eligible = result.status === 'SUCCEEDED'
    ? await filterAvailableCampaignBusinesses(prisma, campaignId, forThisSeller(qualifiedBusinesses(result.businesses, niche, terms), await loadSellerDescription()).filter((business) => meetsRequirements(business, require)))
    : [];
  const batch = eligible.slice(0, remaining);

  await prisma.$transaction(async (tx) => {
    await persistCampaignCandidates(tx, campaignId, batch, null, niche, terms);
    const candidateCount = await countVisibleCampaignCandidates(tx, campaignId);
    const exhausted = candidateCount >= current.maxCandidates;
    const saved = await tx.researchCampaign.updateMany({
      where: { id: campaignId, status: 'RUNNING', checkpointVersion: current.checkpointVersion },
      data: {
        checkpoint: { ...latestCheckpoint, apifyAttempted: true, apifyCompleted: true, apifyRunId: latestCheckpoint.apifyRunId },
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

async function completeApifyAttempt(campaignId: string) {
  const current = await prisma.researchCampaign.findUnique({ where: { id: campaignId } });
  if (!current || current.status !== 'RUNNING') return;
  const checkpoint = parseCheckpoint(current.checkpoint);
  await prisma.researchCampaign.updateMany({
    where: { id: campaignId, status: 'RUNNING', checkpointVersion: current.checkpointVersion },
    data: {
      checkpoint: { ...checkpoint, apifyAttempted: true, apifyCompleted: true },
      checkpointVersion: { increment: 1 }
    }
  });
}

function readBooleanCriterion(value: unknown, key: string) {
  return Boolean(value && typeof value === 'object' && (value as Record<string, unknown>)[key] === true);
}

function apifyCheckpoint(checkpoint: CampaignCheckpoint) {
  return {
    ...(checkpoint.apifyAttempted ? { apifyAttempted: true } : {}),
    ...(checkpoint.apifyAttemptedAt ? { apifyAttemptedAt: checkpoint.apifyAttemptedAt } : {}),
    ...(checkpoint.apifyCompleted ? { apifyCompleted: true } : {}),
    ...(checkpoint.apifyRunId ? { apifyRunId: checkpoint.apifyRunId } : {}),
    ...(checkpoint.fsqSearch ? { fsqSearch: checkpoint.fsqSearch } : {})
  };
}

function campaignSearchShortfallMessage(candidateCount: number, maxCandidates: number, checkpoint: CampaignCheckpoint) {
  if (checkpoint.nationalCoverageLimitReached) {
    return `A pesquisa atingiu o limite de cobertura nacional desta execução e encontrou ${candidateCount} de ${maxCandidates} empresas válidas. O lote incompleto não foi liberado.`;
  }
  if (checkpoint.nationalAreaFailure) {
    return `Uma ou mais áreas não puderam ser consultadas, e a pesquisa encontrou ${candidateCount} de ${maxCandidates} empresas válidas. O lote incompleto não foi liberado.`;
  }
  return `O Darwin percorreu as áreas disponíveis na cobertura nacional e encontrou ${candidateCount} de ${maxCandidates} empresas válidas. O lote incompleto não foi liberado.`;
}
