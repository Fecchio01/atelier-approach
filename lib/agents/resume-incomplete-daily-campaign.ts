import type { ResearchCampaign } from '@prisma/client';

import { prisma } from '@/lib/db';
import { advanceDailyCampaign } from '@/lib/agents/autonomous-prospecting-cron';
import { isStalled } from '@/lib/research/campaign-recovery';
import { dailyKeyPrefix, isRoutineKey } from '@/lib/research/daily-plan';

type ResumeOutcome = { resumed: boolean; reason?: string; campaignId?: string; workflowRunId?: string };

export async function resumeIncompleteDailyCampaign(): Promise<ResumeOutcome> {
  const settings = await prisma.agentAutomationSettings.findUnique({ where: { id: 'team' } });
  if (settings?.paused) return { resumed: false, reason: 'paused' };

  const stored = await prisma.researchCampaign.findMany({
    where: { ownerId: 'team', idempotencyKey: { startsWith: dailyKeyPrefix() } },
    orderBy: { createdAt: 'asc' }
  });
  // Turning the routine off does not drop the searches asked for in the chat.
  const campaigns = settings?.prospectingEnabled === false ? stored.filter(({ idempotencyKey }) => !isRoutineKey(idempotencyKey)) : stored;
  if (stored.length && !campaigns.length) return { resumed: false, reason: 'paused' };

  let outcome: ResumeOutcome = { resumed: false, reason: 'not_completed' };
  for (const campaign of campaigns) {
    const result = await resumeCampaign(campaign);
    if (result.resumed || !outcome.resumed) outcome = result;
  }
  return outcome;
}

async function resumeCampaign(campaign: ResearchCampaign): Promise<ResumeOutcome> {
  if (campaign.status !== 'COMPLETED' && !isStalled(campaign)) return { resumed: false, reason: 'not_completed' };
  const response = await advanceDailyCampaign(campaign);
  const body = await response.json() as { reused?: boolean; reason?: string; workflowRunId?: string };
  if (!response.ok) return { resumed: false, reason: 'dispatch_failed' };
  return body.reused === false
    ? { resumed: true, campaignId: campaign.id, workflowRunId: body.workflowRunId }
    : { resumed: false, reason: body.reason ?? 'batch_ready' };
}
