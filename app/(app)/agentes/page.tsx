import { redirect } from 'next/navigation';
import { getCurrentUser } from '@/lib/auth';
import { AgentAutomationControl } from '@/components/agent-automation-control';
import { AgentNextActions } from '@/components/agent-next-actions';
import { AutonomousProspectingPanel, type AutonomousCampaign, type ProspectAnalysis } from '@/components/autonomous-prospecting-panel';
import { automationPolicy } from '@/lib/agents/policy';
import { prisma } from '@/lib/db';
import { analyzeCandidate } from '@/lib/research/adherence';
import { explainShortfall, readShortfall } from '@/lib/research/campaign-recovery';
import { canManage } from '@/lib/roles';
import { readSearchTerms } from '@/lib/research/niche-terms';
import { fillList } from '@/lib/research/daily-list';
import { dailyKeyPrefix } from '@/lib/research/daily-plan';
import { getCategoryCalibration } from '@/lib/research/feedback';
import { countVisibleCampaignCandidates, matchesStoredCandidateNiche, readCategoryHierarchy } from '@/lib/research/candidates';

export default async function AgentsPage() {
  const user = await getCurrentUser();
  if (!user) redirect('/login');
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
    explanation: explainShortfall(campaign, availableCounts[index] ?? 0, { paused: settings?.paused, routineEnabled: settings?.prospectingEnabled }),
    updatedAt: campaign.updatedAt.toISOString(),
    createdAt: campaign.createdAt.toISOString(),
    candidates: fillList(campaign.candidates
      .filter(({ candidate }) => matchesStoredCandidateNiche(candidate, campaign.niche, readSearchTerms(campaign.criteria))), campaign.maxCandidates)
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

  const manages = canManage(user);
  const enabled = settings?.prospectingEnabled ?? true;
  const paused = settings?.paused ?? false;
  const dailyLimit = settings?.prospectingDailyLimit ?? 10;
  const time = settings?.prospectingTime ?? '09:00';

  return <div className="mx-auto max-w-3xl space-y-section p-page pt-6 md:pt-10">
    <AutonomousProspectingPanel initialCampaigns={campaigns} dailyLimit={dailyLimit} time={time} enabled={enabled} paused={paused} manages={manages} />
    <AgentNextActions />
    <AgentAutomationControl
      initiallyPaused={paused} enabled={enabled} time={time} dailyLimit={dailyLimit} niches={settings?.prospectingNiches ?? []}
      lastRun={campaigns[0]?.createdAt ?? null} activeCadences={activeCadences} waitingTasks={waitingTasks} manages={manages}
    />
    <details className="px-4 text-caption text-ink-3">
      <summary className="flex min-h-tap cursor-pointer items-center font-semibold desk:min-h-9">Como o Darwin trabalha</summary>
      <p className="mt-1">Pesquisa em dados públicos todos os dias. Sugestões e rascunhos ficam para revisão: o funil e as mensagens só mudam quando alguém da equipe decide. Confira nome e endereço antes de adicionar uma empresa.</p>
      <p className="mt-2">Política {automationPolicy.version} · até {automationPolicy.maxRunsPerMemberPerDay} análises por pessoa ao dia.</p>
    </details>
  </div>;
}
