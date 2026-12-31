// What "Hoje" reads: one query per kind of source, only the open rows, limited to the company by `prisma`.
import { CadenceStatus, type Prisma } from '@prisma/client';

import { prisma } from './db';
import { dailyKeyPrefix } from './research/daily-plan';
import { addDays, saoPauloDay, saoPauloTime } from './sao-paulo';
import { buildQueue, clientSilenceDays, stalledDays } from './today';

const leadFields = {
  id: true, name: true, phone: true, whatsapp: true, stage: true, version: true, stageEnteredAt: true,
  lastMeaningfulInteractionAt: true, postFollowUpAt: true, meetingAt: true, wonAt: true, wonById: true
} satisfies Prisma.LeadSelect;

export async function getTodayQueue(now = new Date()) {
  const today = saoPauloDay(now);
  const tomorrow = saoPauloTime(addDays(today, 1), 0);
  /** Silent for at least that many calendar days. */
  const before = (days: number) => saoPauloTime(addDays(today, 1 - days), 0);
  const quiet = (days: number): Prisma.LeadWhereInput => ({
    stageEnteredAt: { lt: before(days) },
    OR: [{ lastMeaningfulInteractionAt: null }, { lastMeaningfulInteractionAt: { lt: before(days) } }]
  });
  // Something already set for a later day: the company is being looked after.
  const nothingAhead: Prisma.LeadWhereInput[] = [
    { followUps: { none: { state: 'PENDING', dueDate: { gte: tomorrow } } } },
    { crmTasks: { none: { state: 'PENDING', dueDate: { gte: tomorrow } } } },
    { NOT: { cadenceEnrollment: { is: { status: CadenceStatus.ACTIVE, nextDueAt: { gte: tomorrow } } } } }
  ];
  const open = { lead: { stage: { not: 'DISCARDED' as const } } };

  const [followUps, tasks, meetings, stalled, clients, members] = await Promise.all([
    prisma.followUp.findMany({
      where: { state: 'PENDING', dueDate: { lt: tomorrow }, ...open },
      select: { id: true, dueDate: true, ownerId: true, returnStage: true, note: true, lead: { select: leadFields } }
    }),
    prisma.crmTask.findMany({
      where: { state: 'PENDING', dueDate: { lt: tomorrow }, ...open },
      select: { id: true, title: true, priority: true, dueDate: true, assigneeId: true, updatedAt: true, effectKey: true, lead: { select: leadFields } }
    }),
    prisma.lead.findMany({ where: { stage: 'MEETING', meetingAt: { lt: tomorrow } }, select: leadFields }),
    prisma.lead.findMany({
      where: { AND: [...nothingAhead, { OR: [
        { stage: { in: ['PROPOSAL', 'IN_CONVERSATION', 'INTEREST', 'QUALIFIED'] }, ...quiet(stalledDays) },
        // In Follow-up it is only stalled when the return itself is gone.
        { stage: 'FOLLOW_UP', followUps: { none: { state: 'PENDING' } }, ...quiet(stalledDays) },
        // A return was made and nothing was said or scheduled since.
        { stage: { in: ['NEW', 'CONTACTED', 'NO_RESPONSE'] }, postFollowUpAt: { lt: before(stalledDays) }, ...quiet(stalledDays) },
        { stage: 'MEETING', meetingAt: null }
      ] }] },
      select: leadFields
    }),
    prisma.lead.findMany({
      where: { stage: 'WON', AND: [...nothingAhead, quiet(clientSilenceDays), { OR: [{ wonAt: null }, { wonAt: { lt: before(clientSilenceDays) } }] }] },
      select: leadFields
    }),
    prisma.memberProfile.findMany({ where: { removedAt: null }, select: { id: true, name: true } })
  ]);

  const names: Record<string, string> = Object.fromEntries(members.map(({ id, name }) => [id, name]));
  const items = buildQueue({ followUps, tasks, meetings, stalled, clients }, now);
  // Who left answers for nothing: their work is the team's.
  for (const item of items) {
    for (const reason of item.reasons) if (reason.ownerId && !names[reason.ownerId]) reason.ownerId = null;
  }
  return { items, names };
}

/** What to offer when there is nothing to do. */
export async function getTodayNextSteps() {
  const [companies, fromDarwin] = await Promise.all([
    prisma.lead.count(),
    prisma.prospectCandidate.count({
      where: {
        leadId: null, discardedAt: null, status: { not: 'REJECTED' },
        campaigns: { some: { campaign: { ownerId: 'team', idempotencyKey: { startsWith: dailyKeyPrefix() } } } }
      }
    })
  ]);
  return { isNew: companies === 0, darwinFoundToday: fromDarwin > 0 };
}
