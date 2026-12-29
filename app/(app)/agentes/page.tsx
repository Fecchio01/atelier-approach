import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/lib/auth';
import { PageHeading } from '@/components/ui';
import { AgentAutomationControl } from '@/components/agent-automation-control';
import { AgentNextActions } from '@/components/agent-next-actions';
import { AutonomousProspectingPanel, type AutonomousCampaign, type ProspectAnalysis } from '@/components/autonomous-prospecting-panel';
import { automationPolicy } from '@/lib/agents/policy';
import { prisma } from '@/lib/db';
import { analyzeCandidate } from '@/lib/research/adherence';
import { readShortfall } from '@/lib/research/campaign-recovery';
import { readSearchTerms } from '@/lib/research/niche-terms';
import { dailyKeyPrefix } from '@/lib/research/daily-plan';
import { getCategoryCalibration } from '@/lib/research/feedback';
import { countVisibleCampaignCandidates, matchesStoredCandidateNiche, readCategoryHierarchy } from '@/lib/research/candidates';

export default async function AgentsPage() {
  if (!await getCurrentUser()) redirect('/login');
  const [settings, activeCadences, waitingTasks, records] = await Promise.all([
    prisma.agentAutomationSettings.findUnique({ where: { id: 'team' } }),
    prisma.cadenceEnrollment.count({ where: { status: { in: ['ACTIVE', 'WAITING_HUMAN'] } } }),
    prisma.crmTask.count({ where: { state: 'PENDING', effectKey: { startsWith: 'cadence:' } } }),
    prisma.researchCampaign.findMany({
      where: { ownerId: 'team', idempotencyKey: { startsWith: dailyKeyPrefix() } },
      orderBy: { createdAt: 'desc' },
      take: 12,
      include: { candidates: { orderBy: { firstSeenAt: 'desc' }, take: 100, include: { candidate: { include: { evidence: { orderBy: { capturedAt: 'desc' }, take: 8 }, feedback: { select: { outcome: true, reason: true } } } } } } }
    })
  ]);
  const matchingLeads = await prisma.lead.findMany({
    where: { osmId: { in: records.flatMap((campaign) => campaign.candidates.map(({ candidate }) => candidate.externalId)) } },
    select: { id: true, osmId: true, discardedAt: true }
  });
  const availableCounts = await Promise.all(records.map((campaign) => countVisibleCampaignCandidates(prisma, campaign.id)));
  const categories = [...new Set(records.flatMap((campaign) => campaign.candidates.map(({ candidate }) => candidate.category).filter((value): value is string => Boolean(value?.trim()))))];
  const calibrations = new Map(await Promise.all(categories.map(async (category) => [category, await getCategoryCalibration(category)] as const)));
  const leadByExternalId = new Map(matchingLeads.map((lead) => [lead.osmId, lead]));
  const campaigns: AutonomousCampaign[] = records.map((campaign, index) => ({
    nationalFallbackUsed: Boolean(campaign.checkpoint && typeof campaign.checkpoint === 'object' && !Array.isArray(campaign.checkpoint)
      && (campaign.checkpoint as { nationalFallbackUsed?: unknown }).nationalFallbackUsed === true),
    nationalSearchVersion: campaign.checkpoint && typeof campaign.checkpoint === 'object' && !Array.isArray(campaign.checkpoint)
      && typeof (campaign.checkpoint as { nationalSearchVersion?: unknown }).nationalSearchVersion === 'number'
      ? (campaign.checkpoint as { nationalSearchVersion: number }).nationalSearchVersion : undefined,
    id: campaign.id,
    idempotencyKey: campaign.idempotencyKey,
    name: campaign.name,
    niche: campaign.niche,
    region: campaign.region,
    city: campaign.city,
    status: campaign.status,
    maxCandidates: campaign.maxCandidates,
    candidateCount: availableCounts[index] ?? 0,
    maxAreas: campaign.maxAreas,
    completedAreas: campaign.completedAreas,
    error: campaign.error,
    shortfall: readShortfall(campaign.checkpoint),
    updatedAt: campaign.updatedAt.toISOString(),
    createdAt: campaign.createdAt.toISOString(),
    candidates: campaign.candidates
      .filter(({ candidate }) => matchesStoredCandidateNiche(candidate, campaign.niche, readSearchTerms(campaign.criteria)))
      .slice(0, campaign.maxCandidates)
      .map(({ candidate, firstSeenAt }) => ({
      firstSeenAt: firstSeenAt.toISOString(),
      candidate: {
        id: candidate.id,
        leadId: candidate.leadId ?? leadByExternalId.get(candidate.externalId)?.id ?? null,
        leadIsDiscarded: Boolean(leadByExternalId.get(candidate.externalId)?.discardedAt),
        discardedAt: candidate.discardedAt?.toISOString() ?? null,
        feedbackReason: candidate.feedback?.outcome === 'DISCARDED' ? candidate.feedback.reason : null,
        calibrationHint: calibrations.get(candidate.category ?? '')?.label ?? null,
        name: candidate.name,
        source: candidate.source,
        status: candidate.status,
        category: candidate.category,
        address: candidate.address,
        phone: candidate.phone,
        website: candidate.website,
        instagram: candidate.instagram,
        whatsapp: candidate.whatsapp,
        imageUrl: candidate.imageUrl,
        commercialAnalysis: (() => {
          const analysis = analyzeCandidate({
            niche: campaign.niche,
            terms: readSearchTerms(campaign.criteria),
            source: candidate.source,
            name: candidate.name,
            category: candidate.category,
            categoryHierarchy: readCategoryHierarchy(candidate.commercialAnalysis),
            address: candidate.address,
            phone: candidate.phone,
            website: candidate.website,
            instagram: candidate.instagram,
            whatsapp: candidate.whatsapp,
            latitude: candidate.latitude,
            longitude: candidate.longitude,
            status: candidate.status
          }) as unknown as ProspectAnalysis;
          const adjustment = calibrations.get(candidate.category ?? '')?.fitAdjustment ?? 0;
          const calibratedFit = Math.max(0, Math.min(100, analysis.fitScore + adjustment));
          return { ...analysis, fitScore: candidate.status === 'REVIEW_IDENTITY' ? Math.min(45, calibratedFit) : calibratedFit };
        })(),
        evidence: candidate.evidence.map(({ id, field, value, source, verified }) => ({ id, field, value, source, verified }))
      }
    }))
  }));

  return <section className="mx-auto max-w-[1520px] px-5 py-7 md:px-8 md:py-9">
    <PageHeading eyebrow="Agente autônomo" title="Pesquisa diária de empresas" description="O agente escolhe nichos e regiões, pesquisa empresas e apresenta a análise para a equipe." />
    <AutonomousProspectingPanel initialCampaigns={campaigns} dailyLimit={settings?.prospectingDailyLimit ?? 10} enabled={settings?.prospectingEnabled ?? true} paused={settings?.paused ?? false} />
    <AgentNextActions />
    <AgentAutomationControl initiallyPaused={settings?.paused ?? false} activeCadences={activeCadences} waitingTasks={waitingTasks} />
    <details className="mt-4 rounded-xl border border-white/[0.08] bg-white/[0.02] p-4 text-sm text-white/55">
      <summary className="min-h-10 cursor-pointer py-2 font-medium text-white/75">Como o Darwin trabalha</summary>
      <p className="mt-2">Pesquisa pública diária; sugestões e rascunhos ficam para revisão. O funil e as mensagens só mudam com ação da equipe.</p>
      <p className="mt-2 text-xs text-white/40">Política {automationPolicy.version} · até {automationPolicy.maxRunsPerMemberPerDay} análises por membro/dia.</p>
    </details>
  </section>;
}
