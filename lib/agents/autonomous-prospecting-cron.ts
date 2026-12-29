import { forEachOrganization } from '@/lib/organizations';
import { currentOrganizationId } from '@/lib/tenant';
import { Prisma, type ResearchCampaign } from '@prisma/client';

import { prisma } from '@/lib/db';
import { AUTONOMOUS_CAMPAIGN_OWNER_ID, AUTONOMOUS_MAX_AREA_QUERIES, getSaoPauloDateKey } from '@/lib/research/autonomous';
import { dailyKeyPrefix, isRoutineKey, routineKey, routineTargets } from '@/lib/research/daily-plan';
import { parsePreferences, type ContactRequirement, type PreferredCity } from '@/lib/research/preferences';
import { planCampaignAreas } from '@/lib/research/campaign-plan';
import { isStalled, MAX_STALL_RESTARTS, reopenedCheckpoint, resumeRefusal } from '@/lib/research/campaign-recovery';
import { countVisibleCampaignCandidates } from '@/lib/research/candidates';
import { cancelProspectingRun, startProspectingCampaign } from '@/lib/research/runtime';

const INITIAL_AREAS = 8;
const DISPATCH_LEASE_MS = 60_000;
// Shorter than the hour between two runs, so a failure is always retried by the next one.
const DISPATCH_RETRY_BACKOFF_MS = 30 * 60_000;
const MAX_DISPATCH_RETRIES = 3;
// Within the 60 seconds of the hourly job. A company cut off here is picked up the next hour.
const COMPANY_TIMEOUT_MS = 25_000;
const COMPANIES_AT_ONCE = 5;

function getSaoPauloHour(now = new Date()) {
  return Number(new Intl.DateTimeFormat('en-US', { timeZone: 'America/Sao_Paulo', hour: '2-digit', hourCycle: 'h23' }).format(now));
}

function changedAfterScheduledTime(dateKey: string, scheduledTime: string, changedAt: Date | null | undefined) {
  if (!changedAt || getSaoPauloDateKey(changedAt) !== dateKey) return false;
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit', second: '2-digit', hourCycle: 'h23'
  }).formatToParts(changedAt);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((item) => item.type === type)?.value ?? '00';
  const changedTime = `${part('hour')}:${part('minute')}:${part('second')}`;
  return changedTime >= `${scheduledTime}:00`;
}

export async function runAutonomousProspecting(request: Request, expectedHour?: number) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get('authorization') !== `Bearer ${secret}`) {
    return Response.json({ error: 'Unauthorized' }, { status: 401 });
  }

  const results = await forEachOrganization(() => runCompanyProspecting(expectedHour), { concurrency: COMPANIES_AT_ONCE, timeoutMs: COMPANY_TIMEOUT_MS });
  if (results.length === 1) return results[0];
  const companies = await Promise.all(results.map((result) => result.json()));
  return Response.json({ companies }, { status: Math.max(200, ...results.map((result) => result.status)) });
}

async function runCompanyProspecting(expectedHour?: number): Promise<Response> {
  try {
    const settings = await prisma.agentAutomationSettings.findUnique({ where: { id: 'team' } });
    if (settings?.paused) return Response.json({ skipped: true, reason: 'automation_paused' });
    // Turning the routine off does not drop the searches asked for in the chat.
    const routineOff = settings?.prospectingEnabled === false;

    let configuredTime: string | null = null;
    let currentHour: number | null = null;
    if (expectedHour !== undefined) {
      currentHour = getSaoPauloHour();
      configuredTime = settings?.prospectingTime ?? '09:00';
      const configuredHour = Number(configuredTime.slice(0, 2));
      if (expectedHour < configuredHour) return Response.json({ skipped: true, reason: 'before_configured_time' });
    }

    const dateKey = getSaoPauloDateKey();
    const stored = await prisma.researchCampaign.findMany({
      where: { ownerId: AUTONOMOUS_CAMPAIGN_OWNER_ID, idempotencyKey: { startsWith: dailyKeyPrefix(dateKey) } },
      orderBy: { createdAt: 'asc' }
    });
    const existing = routineOff ? stored.filter((campaign) => !isRoutineKey(campaign.idempotencyKey)) : stored;
    if (routineOff && !existing.length) return Response.json({ skipped: true, reason: 'research_disabled' });
    const configuredHour = Number((configuredTime ?? '09:00').slice(0, 2));
    let campaigns = existing;
    if (expectedHour !== undefined && currentHour !== expectedHour) {
      const retryWindowOpen = currentHour !== null && currentHour >= configuredHour;
      campaigns = retryWindowOpen ? existing.filter(({ status }) => ['FAILED', 'RUNNING', 'COMPLETED'].includes(status)) : [];
      if (!campaigns.length) return Response.json({ skipped: true, reason: 'outside_scheduled_hour' });
    } else {
      const hasRoutine = existing.some((campaign) => isRoutineKey(campaign.idempotencyKey));
      const replaced = existing.some((campaign) => toCheckpointRecord(campaign.criteria).replacesRoutine === true);
      const changedTooLate = expectedHour !== undefined && expectedHour >= configuredHour
        && changedAfterScheduledTime(dateKey, configuredTime ?? '09:00', settings?.prospectingTimeUpdatedAt);
      if (!routineOff && !hasRoutine && !replaced) {
        if (changedTooLate && !existing.length) {
          return Response.json({ skipped: true, reason: 'schedule_was_changed_after_its_window' });
        }
        if (!changedTooLate) {
          const preferences = parsePreferences(settings?.darwinPreferences);
          const targets = routineTargets(dateKey, settings?.prospectingNiches ?? [], settings?.prospectingDailyLimit ?? 10, preferences.cities);
          const routine = [];
          for (const [index, target] of targets.entries()) routine.push(await createRoutineCampaign(dateKey, index, target, preferences.require, preferences.cities));
          campaigns = [...routine, ...existing];
        }
      }
    }

    const results = [];
    for (const campaign of campaigns) {
      try {
        results.push(await advanceDailyCampaign(campaign));
      } catch (error) {
        console.error('[cron/autonomous-prospecting] Campaign could not advance', { campaignId: campaign.id, error });
        results.push(Response.json({ campaignId: campaign.id, error: 'Não foi possível avançar esta pesquisa agora.' }, { status: 500 }));
      }
    }
    if (results.length === 1) return results[0];
    const bodies = await Promise.all(results.map((result) => result.json()));
    return Response.json({ campaigns: bodies }, { status: Math.max(200, ...results.map((result) => result.status)) });
  } catch (error) {
    console.error('[cron/autonomous-prospecting] Daily research failed', error);
    return Response.json({ error: 'Não foi possível iniciar a pesquisa diária.' }, { status: 500 });
  }
}

async function createRoutineCampaign(dateKey: string, index: number, target: ReturnType<typeof routineTargets>[number], require: ContactRequirement[], cities: PreferredCity[]) {
  const idempotencyKey = routineKey(dateKey, index);
  const plan = await planCampaignAreas({ niche: target.niche, region: target.region, city: target.city, maxAreas: INITIAL_AREAS }).catch((error) => {
    console.error('[cron/autonomous-prospecting] No source is ready for this niche', { niche: target.niche, error });
    return null;
  });

  try {
    return await prisma.researchCampaign.create({
      data: {
        ownerId: AUTONOMOUS_CAMPAIGN_OWNER_ID,
        idempotencyKey,
        requestFingerprint: `${dateKey}:${target.niche}:${target.region}`,
        name: `Pesquisa diária · ${target.niche} · ${target.city}`,
        niche: target.niche,
        region: target.region,
        city: target.city,
        maxCandidates: target.count,
        maxAreas: AUTONOMOUS_MAX_AREA_QUERIES,
        criteria: { automatic: true, phoneOnly: false, digitalPresence: false, require, lockCity: target.lockCity, pinnedCity: false,
          otherCities: cities.filter(({ city, state }) => `${city}, ${state}` !== target.region) },
        checkpoint: plan ? { areas: plan.areas } : { areas: [], planPending: true },
        release: plan?.release ?? null,
        // Saved anyway: the screen shows what happened and the next hour tries again.
        ...(plan ? {} : { status: 'FAILED' as const, error: 'A fonte de empresas não respondeu. O Darwin tentará de novo na próxima hora.' })
      }
    });
  } catch (error) {
    if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== 'P2002') throw error;
    const current = await prisma.researchCampaign.findUnique({ where: { organizationId_idempotencyKey: { organizationId: await currentOrganizationId(), idempotencyKey } } });
    if (!current) throw error;
    return current;
  }
}

/** Starts, resumes or retries one campaign of the day. */
export async function advanceDailyCampaign(initial: ResearchCampaign): Promise<Response> {
    let campaign: ResearchCampaign | null = initial;
    if (campaign.status === 'COMPLETED') {
      const availableCount = await countVisibleCampaignCandidates(prisma, campaign.id);
      if (availableCount >= campaign.maxCandidates) {
        if (campaign.candidateCount !== availableCount || campaign.error) {
          await prisma.researchCampaign.updateMany({
            where: { id: campaign.id, status: 'COMPLETED', checkpointVersion: campaign.checkpointVersion },
            data: { candidateCount: availableCount, error: null }
          });
        }
        return Response.json({ campaignId: campaign.id, status: campaign.status, reused: true });
      }

      const refusal = resumeRefusal(campaign);
      if (refusal) return Response.json({ campaignId: campaign.id, status: campaign.status, reused: true, shortfall: true, reason: refusal });

      const resumed = await prisma.researchCampaign.updateMany({
        where: { id: campaign.id, status: 'COMPLETED', checkpointVersion: campaign.checkpointVersion },
        data: {
          status: 'QUEUED',
          error: null,
          workflowRunId: null,
          dispatchLeaseUntil: null,
          dispatchAttemptedAt: null,
          checkpoint: reopenedCheckpoint(campaign.checkpoint) as Prisma.InputJsonObject,
          checkpointVersion: { increment: 1 },
          candidateCount: availableCount
        }
      });
      if (!resumed.count) {
        return Response.json({ campaignId: campaign.id, status: 'COMPLETED', reused: true });
      }
      campaign = await prisma.researchCampaign.findUnique({ where: { id: campaign.id } });
      if (!campaign) return Response.json({ error: 'Não foi possível retomar a pesquisa diária.' }, { status: 500 });
    }
    if (campaign.status === 'CANCELLED') {
      return Response.json({ campaignId: campaign.id, status: campaign.status, reused: true });
    }
    if (campaign.status === 'FAILED') {
      const checkpoint = toCheckpointRecord(campaign.checkpoint);
      const retryCount = typeof checkpoint.dispatchRetryCount === 'number' ? checkpoint.dispatchRetryCount : 0;
      const lastAttemptAt = campaign.dispatchAttemptedAt ?? campaign.updatedAt;
      if (retryCount >= MAX_DISPATCH_RETRIES || stallRestarts(checkpoint) >= MAX_STALL_RESTARTS) {
        return Response.json({ campaignId: campaign.id, status: campaign.status, reused: true, retriesExhausted: true });
      }
      if (Date.now() - lastAttemptAt.getTime() < DISPATCH_RETRY_BACKOFF_MS) {
        return Response.json({ campaignId: campaign.id, status: campaign.status, reused: true, retryPending: true });
      }
      let areas = (checkpoint.areas ?? []) as Prisma.InputJsonArray;
      let release = campaign.release;
      if (checkpoint.planPending === true) {
        try {
          ({ areas, release } = await planCampaignAreas({ niche: campaign.niche, region: campaign.region, city: campaign.city ?? undefined, maxAreas: INITIAL_AREAS }));
        } catch (error) {
          console.error('[cron/autonomous-prospecting] No source is ready yet', { campaignId: campaign.id, error });
        }
      }
      const { planPending, resumeRounds, ...reopened } = reopenedCheckpoint(checkpoint) as Record<string, unknown>;
      const requeued = await prisma.researchCampaign.updateMany({
        where: { id: campaign.id, status: 'FAILED', checkpointVersion: campaign.checkpointVersion },
        data: {
          status: 'QUEUED',
          error: null,
          workflowRunId: null,
          dispatchLeaseUntil: null,
          dispatchAttemptedAt: null,
          release,
          // A failure does not spend one of the rounds of a short list.
          checkpoint: { ...reopened, areas, ...(checkpoint.resumeRounds ? { resumeRounds: checkpoint.resumeRounds } : {}), dispatchRetryCount: retryCount + 1 } as Prisma.InputJsonObject,
          checkpointVersion: { increment: 1 }
        }
      });
      if (!requeued.count) return Response.json({ campaignId: campaign.id, status: 'FAILED', reused: true });
      campaign = await prisma.researchCampaign.findUnique({ where: { id: campaign.id } });
      if (!campaign) return Response.json({ error: 'Não foi possível recuperar a pesquisa diária.' }, { status: 500 });
    }

    if (campaign.status === 'RUNNING' && campaign.workflowRunId) {
      if (!isStalled(campaign)) return Response.json({ campaignId: campaign.id, status: campaign.status, reused: true });
      const checkpoint = toCheckpointRecord(campaign.checkpoint);
      const restarts = stallRestarts(checkpoint);
      const givenUp = restarts >= MAX_STALL_RESTARTS;
      const stoppedRunId = campaign.workflowRunId;
      const taken = await prisma.researchCampaign.updateMany({
        where: { id: campaign.id, status: 'RUNNING', workflowRunId: stoppedRunId, checkpointVersion: campaign.checkpointVersion },
        data: {
          workflowRunId: null,
          dispatchLeaseUntil: null,
          dispatchAttemptedAt: null,
          checkpointVersion: { increment: 1 },
          ...(givenUp
            ? { status: 'FAILED', error: `A pesquisa parou de avançar e foi reiniciada ${MAX_STALL_RESTARTS} vezes sem sucesso. O que já foi encontrado continua na lista.` }
            // The Google lookup already reserved or paid for stays in the checkpoint.
            : { status: 'QUEUED', checkpoint: { ...checkpoint, stallRestarts: restarts + 1 } as Prisma.InputJsonObject })
        }
      });
      if (!taken.count) return Response.json({ campaignId: campaign.id, status: 'RUNNING', reused: true });
      // Best effort: a run that wakes up later goes on from the same saved progress, so it repeats no paid lookup.
      await cancelProspectingRun(stoppedRunId).catch((error) => {
        console.error('[cron/autonomous-prospecting] Could not cancel the stopped run', { campaignId: initial.id, error });
      });
      if (givenUp) return Response.json({ campaignId: campaign.id, status: 'FAILED', reused: true, retriesExhausted: true });
      campaign = await prisma.researchCampaign.findUnique({ where: { id: campaign.id } });
      if (!campaign) return Response.json({ error: 'Não foi possível recuperar a pesquisa diária.' }, { status: 500 });
    }
    if (campaign.status === 'RUNNING' && campaign.dispatchAttemptedAt) {
      const leaseUntil = campaign.dispatchLeaseUntil?.getTime()
        ?? campaign.dispatchAttemptedAt.getTime() + DISPATCH_LEASE_MS;
      if (leaseUntil > Date.now()) {
        return Response.json({ campaignId: campaign.id, status: campaign.status, reused: true });
      }

      const recovered = await prisma.researchCampaign.updateMany({
        where: { id: campaign.id, status: 'RUNNING', workflowRunId: null, dispatchAttemptedAt: campaign.dispatchAttemptedAt },
        data: { status: 'QUEUED', dispatchLeaseUntil: null, dispatchAttemptedAt: null }
      });
      if (!recovered.count) return Response.json({ campaignId: campaign.id, status: 'RUNNING', reused: true });
      campaign = await prisma.researchCampaign.findUnique({ where: { id: campaign.id } });
      if (!campaign) return Response.json({ error: 'Não foi possível recuperar a pesquisa diária.' }, { status: 500 });
    }

    const now = new Date();
    const lease = await prisma.researchCampaign.updateMany({
      where: { id: campaign.id, status: campaign.status, workflowRunId: null, OR: [{ dispatchLeaseUntil: null }, { dispatchLeaseUntil: { lt: now } }] },
      data: { status: 'RUNNING', dispatchLeaseUntil: new Date(now.getTime() + DISPATCH_LEASE_MS), dispatchAttemptedAt: now }
    });
    if (!lease.count) return Response.json({ campaignId: campaign.id, status: campaign.status, reused: true });

    let workflow: Awaited<ReturnType<typeof startProspectingCampaign>>;
    try {
      workflow = await startProspectingCampaign(campaign.id);
    } catch (error) {
      console.error('[cron/autonomous-prospecting] Could not dispatch daily campaign', { campaignId: campaign.id, error });
      await prisma.researchCampaign.updateMany({
        where: { id: campaign.id, status: 'RUNNING', workflowRunId: null, dispatchAttemptedAt: { not: null } },
        data: { status: 'FAILED', dispatchLeaseUntil: null, error: 'Não foi possível confirmar o início da pesquisa. Confira o status antes de tentar novamente.' }
      });
      return Response.json({ error: 'A pesquisa diária foi salva, mas não pôde ser iniciada.' }, { status: 503 });
    }

    try {
      await prisma.researchCampaign.update({ where: { id: campaign.id }, data: { workflowRunId: workflow.runId, dispatchLeaseUntil: null, dispatchAttemptedAt: null } });
    } catch (error) {
      console.error('[cron/autonomous-prospecting] Workflow started but run id could not be persisted', { campaignId: campaign.id, error });
      return Response.json({ campaignId: campaign.id, status: 'RUNNING', reused: true, confirmationPending: true }, { status: 202 });
    }

    return Response.json({ campaignId: campaign.id, workflowRunId: workflow.runId, status: 'RUNNING', reused: false });
}

function stallRestarts(checkpoint: Record<string, unknown>) {
  return typeof checkpoint.stallRestarts === 'number' ? checkpoint.stallRestarts : 0;
}

function toCheckpointRecord(value: Prisma.JsonValue): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? value as Record<string, unknown>
    : {};
}
