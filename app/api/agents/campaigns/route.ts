import { currentOrganizationId } from '@/lib/tenant';
import { createHash } from 'node:crypto';
import { Prisma } from '@prisma/client';

import { getCurrentUser } from '@/lib/auth';
import { prisma } from '@/lib/db';
import { createResearchCampaignSchema } from '@/lib/research/contracts';
import { planCampaignAreas } from '@/lib/research/campaign-plan';
import { explainShortfall, readShortfall } from '@/lib/research/campaign-recovery';
import { startProspectingCampaign } from '@/lib/research/runtime';
import { analyzeCandidate, MIN_ADHERENCE } from '@/lib/research/adherence';
import { readSearchTerms } from '@/lib/research/niche-terms';
import { fillList } from '@/lib/research/daily-list';
import { dailyKeyPrefix } from '@/lib/research/daily-plan';
import { dataQualityScore } from '@/lib/lead-score';
import { countVisibleCampaignCandidates, matchesStoredCandidateNiche } from '@/lib/research/candidates';

export const runtime = 'nodejs';

const MAX_DAILY_CANDIDATE_BUDGET = 20;
const DISPATCH_LEASE_MS = 60_000;

type StoredCandidate = { candidate: { source?: string; name: string; category: string | null; status: 'NEW' | 'REVIEW_IDENTITY' | 'APPROVED' | 'REJECTED' | 'PROMOTED'; commercialAnalysis: unknown; phone: string | null; website: string | null; instagram: string | null; whatsapp: string | null; address: string | null; imageUrl: string | null; latitude: number | null; longitude: number | null } };

// Re-scored with the current niche rules, so candidates saved by older runs show the real fit
// (not the stale 42%) and are ranked fairly.
function freshAnalysis(item: StoredCandidate, niche: string, terms: string[]) {
  const { candidate } = item;
  const stored = candidate.commercialAnalysis && typeof candidate.commercialAnalysis === 'object' && !Array.isArray(candidate.commercialAnalysis)
    ? candidate.commercialAnalysis as Record<string, unknown> : {};
  return analyzeCandidate({ niche, terms, source: candidate.source, name: candidate.name, category: candidate.category,
    categoryHierarchy: typeof stored.categoryHierarchy === 'string' ? stored.categoryHierarchy : null,
    address: candidate.address, phone: candidate.phone, website: candidate.website, instagram: candidate.instagram,
    whatsapp: candidate.whatsapp, latitude: candidate.latitude, longitude: candidate.longitude, status: candidate.status });
}

/** Only strong niche fits (>= 80), best-documented companies first, with the current analysis attached. */
function bestCandidatesFirst<T extends StoredCandidate>(items: T[], niche: string, terms: string[]): T[] {
  return items
    .map((item) => {
      const analysis = freshAnalysis(item, niche, terms);
      const stored = item.candidate.commercialAnalysis;
      const merged = { ...(stored && typeof stored === 'object' && !Array.isArray(stored) ? stored : {}), ...analysis };
      return {
        item: { ...item, candidate: { ...item.candidate, commercialAnalysis: merged } } as T,
        fit: analysis.fitScore,
        quality: dataQualityScore({ osmId: '', source: 'Overture', ...item.candidate } as never)
      };
    })
    .filter(({ fit }) => fit >= MIN_ADHERENCE)
    .sort((first, second) => second.fit - first.fit || second.quality - first.quality || first.item.candidate.name.localeCompare(second.item.candidate.name, 'pt-BR'))
    .map(({ item }) => item);
}

export async function GET(request: Request) {
  const user = await getCurrentUser();
  if (!user) return Response.json({ error: 'Não autorizado.' }, { status: 401 });

  const url = new URL(request.url);
  const autonomousToday = url.searchParams.get('scope') === 'autonomous-today';
  const campaigns = await prisma.researchCampaign.findMany({
    where: autonomousToday
      ? { ownerId: 'team', idempotencyKey: { startsWith: dailyKeyPrefix() } }
      : { OR: [{ ownerId: user.id }, { ownerId: 'team' }] },
    orderBy: { createdAt: 'desc' },
    take: autonomousToday ? 12 : 20,
    include: {
      candidates: {
        orderBy: { firstSeenAt: 'desc' },
        take: 100,
        include: { candidate: { include: { evidence: { orderBy: { capturedAt: 'desc' }, take: 8 } } } }
      }
    }
  });
  const matchingLeads = await prisma.lead.findMany({
    where: { osmId: { in: campaigns.flatMap((campaign) => campaign.candidates.map(({ candidate }) => candidate.externalId)) } },
    select: { id: true, osmId: true, discardedAt: true }
  });
  const leadByExternalId = new Map(matchingLeads.map((lead) => [lead.osmId, lead]));
  const settings = await prisma.agentAutomationSettings.findUnique({ where: { id: 'team' } });
  const campaignsWithLeadState = await Promise.all(campaigns.map(async (campaign) => {
    const availableCandidateCount = await countVisibleCampaignCandidates(prisma, campaign.id);
    return {
      ...campaign,
      nationalFallbackUsed: Boolean(campaign.checkpoint && typeof campaign.checkpoint === 'object' && !Array.isArray(campaign.checkpoint)
        && (campaign.checkpoint as { nationalFallbackUsed?: unknown }).nationalFallbackUsed === true),
      nationalSearchVersion: campaign.checkpoint && typeof campaign.checkpoint === 'object' && !Array.isArray(campaign.checkpoint)
        && typeof (campaign.checkpoint as { nationalSearchVersion?: unknown }).nationalSearchVersion === 'number'
        ? (campaign.checkpoint as { nationalSearchVersion: number }).nationalSearchVersion : undefined,
      candidateCount: availableCandidateCount,
      shortfall: readShortfall(campaign.checkpoint),
      explanation: explainShortfall(campaign, availableCandidateCount, { paused: settings?.paused, routineEnabled: settings?.prospectingEnabled }),
      // Every strong candidate shows as soon as it is saved, so the list does not vanish while the search goes on.
      candidates: fillList(bestCandidatesFirst(campaign.candidates
      .filter(({ candidate }) => matchesStoredCandidateNiche(candidate, campaign.niche, readSearchTerms(campaign.criteria))), campaign.niche, readSearchTerms(campaign.criteria)), campaign.maxCandidates)
      .map((item) => {
      const lead = leadByExternalId.get(item.candidate.externalId);
      return { ...item, candidate: {
        ...item.candidate,
        leadId: item.candidate.leadId ?? lead?.id ?? null,
        leadIsDiscarded: Boolean(lead?.discardedAt)
      } };
      })
    };
  }));
  return Response.json({ campaigns: campaignsWithLeadState }, { headers: { 'Cache-Control': 'private, no-store' } });
}

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return Response.json({ error: 'Não autorizado.' }, { status: 401 });

  let body: unknown;
  try { body = await request.json(); } catch { return Response.json({ error: 'Dados inválidos.' }, { status: 400 }); }
  const parsed = createResearchCampaignSchema.safeParse(body);
  if (!parsed.success) return Response.json({ error: 'Confira nicho, região e limites da campanha.' }, { status: 400 });
  const input = parsed.data;
  const requestFingerprint = createHash('sha256').update(JSON.stringify({
    niche: input.niche, region: input.region, city: input.city ?? null,
    maxCandidates: input.maxCandidates, maxAreas: input.maxAreas,
    phoneOnly: input.phoneOnly, digitalPresence: input.digitalPresence
  })).digest('hex');

  let campaign = await prisma.researchCampaign.findUnique({ where: { organizationId_idempotencyKey: { organizationId: await currentOrganizationId(), idempotencyKey: input.idempotencyKey } } });
  let reused = Boolean(campaign);
  if (campaign && campaign.ownerId !== user.id) return Response.json({ error: 'Chave de campanha inválida.' }, { status: 409 });
  if (campaign && campaign.requestFingerprint !== requestFingerprint) {
    return Response.json({ error: 'Esta chave já foi usada com outros parâmetros.' }, { status: 409 });
  }

  if (!campaign) {
    const dayStart = new Date();
    dayStart.setUTCHours(0, 0, 0, 0);
    const dailyBudget = await prisma.researchCampaign.aggregate({
      where: { ownerId: user.id, createdAt: { gte: dayStart } },
      _sum: { maxCandidates: true }
    });
    if ((dailyBudget._sum.maxCandidates ?? 0) + input.maxCandidates > MAX_DAILY_CANDIDATE_BUDGET) {
      return Response.json({ error: 'O limite de 20 novos candidatos por pessoa, por dia, foi atingido.' }, { status: 429 });
    }

    let plan;
    try {
      plan = await planCampaignAreas({ niche: input.niche, region: input.region, city: input.city, maxAreas: input.maxAreas });
    } catch {
      return Response.json({ error: 'Não foi possível preparar a pesquisa para esta região agora.' }, { status: 503 });
    }

    try {
      campaign = await prisma.researchCampaign.create({
        data: {
          ownerId: user.id,
          idempotencyKey: input.idempotencyKey,
          requestFingerprint,
          name: input.name ?? `${input.niche} · ${input.city ? `${input.city}, ` : ''}${input.region}`,
          niche: input.niche,
          region: input.region,
          city: input.city,
          maxCandidates: input.maxCandidates,
          maxAreas: input.maxAreas,
          criteria: { phoneOnly: input.phoneOnly, digitalPresence: input.digitalPresence },
          checkpoint: { areas: plan.areas },
          release: plan.release
        }
      });
      reused = false;
    } catch (error) {
      if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== 'P2002') throw error;
      campaign = await prisma.researchCampaign.findUnique({ where: { organizationId_idempotencyKey: { organizationId: await currentOrganizationId(), idempotencyKey: input.idempotencyKey } } });
      if (!campaign || campaign.ownerId !== user.id || campaign.requestFingerprint !== requestFingerprint) {
        return Response.json({ error: 'A campanha foi criada em outra solicitação. Atualize e tente novamente.' }, { status: 409 });
      }
      reused = true;
    }
  }

  if (!campaign) return Response.json({ error: 'Não foi possível criar a campanha.' }, { status: 500 });
  if (campaign.status === 'FAILED') {
    campaign = await prisma.researchCampaign.update({
      where: { id: campaign.id },
      data: { status: 'QUEUED', error: null, workflowRunId: null, dispatchLeaseUntil: null }
    });
  }

  let workflowRunId = campaign.workflowRunId;
  if (campaign.status === 'QUEUED' && !workflowRunId) {
    const now = new Date();
    const lease = await prisma.researchCampaign.updateMany({
      where: {
        id: campaign.id,
        status: 'QUEUED',
        workflowRunId: null,
        OR: [{ dispatchLeaseUntil: null }, { dispatchLeaseUntil: { lt: now } }]
      },
      data: { status: 'RUNNING', dispatchLeaseUntil: new Date(now.getTime() + DISPATCH_LEASE_MS) }
    });
    if (lease.count) {
      try {
        const workflow = await startProspectingCampaign(campaign.id);
        workflowRunId = workflow.runId;
        await prisma.researchCampaign.update({ where: { id: campaign.id }, data: { workflowRunId, dispatchLeaseUntil: null } });
      } catch (error) {
        console.error('[agents/campaigns] Could not start campaign workflow', { campaignId: campaign.id, error });
        await prisma.researchCampaign.updateMany({
          where: { id: campaign.id, workflowRunId: null },
          data: { status: 'QUEUED', dispatchLeaseUntil: null, error: 'A campanha será retomada na próxima solicitação.' }
        });
        return Response.json({ error: 'A campanha foi salva e poderá ser retomada ao atualizar.' }, { status: 503 });
      }
    }
  }

  const current = await prisma.researchCampaign.findUnique({ where: { id: campaign.id }, select: { status: true, workflowRunId: true } });
  return Response.json({ campaignId: campaign.id, workflowRunId: current?.workflowRunId ?? workflowRunId, status: current?.status ?? campaign.status, reused }, { status: 202 });
}
