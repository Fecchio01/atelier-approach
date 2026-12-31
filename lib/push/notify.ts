import { Prisma } from '@prisma/client';

import { prisma } from '../db';
import { forEachOrganization } from '../organizations';
import { countVisibleCampaignCandidates } from '../research/candidates';
import { getSaoPauloDateKey } from '../research/autonomous';
import { readRecovery } from '../research/campaign-recovery';
import { dailyKeyPrefix } from '../research/daily-plan';
import { addDays, saoPauloDay, saoPauloTime } from '../sao-paulo';
import { filterQueue, type QueueItem } from '../today';
import { getTodayQueue } from '../today-queue';
import { withTimeout } from '../with-timeout';
import { vapidSettings } from './config';
import { noticeUrl, type NoticeTarget } from './open';
import type { NoticeKind } from './preferences';
import { sendPush, type PushDevice, type PushSender } from './send';

/*
 * What the hourly job tells people. A notice shows on a locked screen: it says how many and of which
 * company of the account, never the name of a customer, a phone, a value or a note.
 */

/** Nothing leaves from 21h to 7h, São Paulo time. */
const quietFrom = 21;
const quietUntil = 7;
const morningFrom = 8;
const morningUntil = 12;
/** A device that has not opened the system for this long stops receiving, like a remembered account. */
export const deviceMaxAgeMs = 30 * 24 * 60 * 60_000;
const keptMs = 30 * 24 * 60 * 60_000;

const hourIn = (instant: Date) => Number(new Intl.DateTimeFormat('en-US', { timeZone: 'America/Sao_Paulo', hour: '2-digit', hourCycle: 'h23' }).format(instant));
const plural = (amount: number, one: string, many: string) => `${amount} ${amount === 1 ? one : many}`;

export async function sendDueNotifications(now = new Date(), send: PushSender = sendPush): Promise<void> {
  const hour = hourIn(now);
  if (!vapidSettings() || hour < quietUntil || hour >= quietFrom) return;
  await forEachOrganization((organizationId) => notifyCompany(organizationId, now, send), { concurrency: 3, timeoutMs: 20_000 });
}

/**
 * The call of the hourly job: only with the secret of the scheduler, and never for so long that the
 * research sharing the run is lost.
 */
export async function sendScheduledNotifications(request: Request) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get('authorization') !== `Bearer ${secret}`) return;
  await withTimeout(sendDueNotifications(), 30_000, 'Os avisos passaram do tempo desta execução.');
}

type Device = PushDevice & { deviceId: string };
type Notice = { kind: NoticeKind; keys: string[]; title: string; body: string; target: NoticeTarget };

async function notifyCompany(organizationId: string, now: Date, send: PushSender) {
  const rows = await prisma.pushSubscription.findMany({
    where: { seenAt: { gt: new Date(now.getTime() - deviceMaxAgeMs) } },
    include: { member: { select: { removedAt: true, passwordStamp: true, notificationPreference: true } } }
  });
  // Removed, or the password changed since this device was turned on: silence.
  const devices = rows.filter((row) => !row.member.removedAt && row.member.passwordStamp === row.passwordStamp);
  const people = new Map<string, { wants: Record<NoticeKind, boolean>; devices: Device[] }>();
  for (const { memberId, member, deviceId, endpoint, p256dh, auth } of devices) {
    const wants = member.notificationPreference;
    if (!wants || !(wants.followUp || wants.morning || wants.darwin)) continue;
    const person = people.get(memberId) ?? { wants, devices: [] };
    person.devices.push({ deviceId, endpoint, p256dh, auth });
    people.set(memberId, person);
  }
  if (!people.size) return;

  const hour = hourIn(now);
  const morning = hour >= morningFrom && hour < morningUntil;
  const wanted = (kind: NoticeKind) => [...people.values()].some((person) => person.wants[kind]);
  const [company, queue, darwin] = await Promise.all([
    prisma.organization.findUnique({ where: { id: organizationId }, select: { name: true } }),
    wanted('followUp') || (morning && wanted('morning')) ? getTodayQueue(now).then(({ items }) => items) : Promise.resolve<QueueItem[]>([]),
    wanted('darwin') ? readyList(now) : null
  ]);
  const name = company?.name ?? 'Arvello Approach';
  const today = getSaoPauloDateKey(now);
  // Until 21h: a phone that was off must not ring in the night.
  const ttl = Math.max(60, Math.round((saoPauloTime(saoPauloDay(now), quietFrom).getTime() - now.getTime()) / 1000));
  await prisma.notificationDelivery.deleteMany({ where: { createdAt: { lt: new Date(now.getTime() - keptMs) }, NOT: { key: { startsWith: 'followUp:' } } } });

  for (const [memberId, { wants, devices: own }] of people) {
    const notices: Notice[] = [];
    if (wants.followUp) {
      const due = queue.flatMap((item) => item.reasons
        .filter((reason) => (reason.kind === 'FOLLOW_UP' || reason.isReturn) && reason.ownerId === memberId && Date.parse(reason.at) <= now.getTime())
        .map((reason) => ({ reason, leadId: item.leadId })));
      // A company with both kinds of return is one company to get back to.
      const companies = new Set(due.map(({ leadId }) => leadId)).size;
      if (due.length) notices.push({
        // The date is part of it: a return moved to another day is told again when that day comes.
        kind: 'followUp', keys: due.map(({ reason }) => `followUp:${reason.id}:${reason.at}`),
        title: companies === 1 ? 'Retorno vencido' : `${companies} retornos vencidos`,
        body: `${name}. Toque para ver.`,
        target: companies === 1 ? { para: 'empresa', item: due[0].leadId } : { para: 'hoje' }
      });
    }
    if (wants.morning && morning) {
      const mine = filterQueue(queue, 'mine', memberId).length;
      const nobodys = queue.filter((item) => item.reasons.every((reason) => !reason.ownerId)).length;
      const parts = [
        mine ? `${plural(mine, 'empresa sua', 'empresas suas')} em Hoje.` : '',
        nobodys ? `${plural(nobodys, 'empresa', 'empresas')} da equipe sem responsável.` : ''
      ].filter(Boolean);
      if (parts.length) notices.push({ kind: 'morning', keys: [`morning:${today}`], title: 'Resumo da manhã', body: `${name}: ${parts.join(' ')}`, target: { para: 'hoje' } });
    }
    if (wants.darwin && darwin) {
      notices.push({ kind: 'darwin', keys: [`darwin:${darwin.date}`], title: 'Lista do Darwin pronta', body: `${name}: ${plural(darwin.count, 'empresa', 'empresas')} para ver.`, target: { para: 'darwin' } });
    }
    for (const notice of notices) {
      try {
        await deliver(memberId, own, notice, ttl, now, send);
      } catch (error) {
        console.error('[push] Could not send a notice', { organizationId, kind: notice.kind, error: error instanceof Error ? error.message : 'unknown' });
      }
    }
  }
}

async function deliver(memberId: string, devices: Device[], { kind, keys, title, body, target }: Notice, ttl: number, now: Date, send: PushSender) {
  // Claimed before it is sent: the primary key lets only one run, of any number at once, keep a key.
  const claimed = await prisma.notificationDelivery.createManyAndReturn({
    data: keys.map((key) => ({ memberId, key, createdAt: now })), skipDuplicates: true, select: { key: true }
  });
  if (!claimed.length) return;
  const message = { title, body, url: noticeUrl(memberId, target), tag: `${memberId}:${kind}` };
  const results = await Promise.all(devices.map(async (device) => {
    const result = await send(device, message, { ttl });
    if (result === 'gone') await prisma.pushSubscription.deleteMany({ where: { memberId, deviceId: device.deviceId, endpoint: device.endpoint } });
    return result;
  }));
  // The service said no to every device: nothing arrived, so the next run may try again.
  if (results.includes('rejected') && !results.includes('sent') && !results.includes('unknown')) {
    await prisma.notificationDelivery.deleteMany({ where: { memberId, key: { in: claimed.map(({ key }) => key) } } });
  }
}

/**
 * The list of the day, once every search of it has had its first round. One that ended after 21h of
 * the evening before is still news in the morning.
 */
async function readyList(now: Date) {
  const day = saoPauloDay(now);
  const dates = [getSaoPauloDateKey(now), getSaoPauloDateKey(saoPauloTime(addDays(day, -1), 12))];
  const lastNight = saoPauloTime(addDays(day, -1), quietFrom);
  const campaigns = await prisma.researchCampaign.findMany({
    where: { ownerId: 'team', OR: dates.map((date) => ({ idempotencyKey: { startsWith: dailyKeyPrefix(date) } })) },
    select: { id: true, idempotencyKey: true, status: true, updatedAt: true, checkpoint: true }
  });
  for (const [index, date] of dates.entries()) {
    const list = campaigns.filter(({ idempotencyKey }) => idempotencyKey.startsWith(dailyKeyPrefix(date)));
    if (!list.length) continue;
    const searching = list.some((campaign) => (campaign.status === 'QUEUED' || campaign.status === 'RUNNING') && !readRecovery(campaign.checkpoint as Prisma.JsonValue).resumeRounds);
    if (searching || (index > 0 && !list.some((campaign) => campaign.updatedAt >= lastNight))) continue;
    const counts = await Promise.all(list.map(({ id }) => countVisibleCampaignCandidates(prisma, id)));
    const count = counts.reduce((sum, value) => sum + value, 0);
    if (count) return { date, count };
  }
  return null;
}
