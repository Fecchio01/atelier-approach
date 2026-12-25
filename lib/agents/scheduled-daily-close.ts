import { forEachOrganization } from '@/lib/organizations';
import { readDailyCloseTime } from '@/lib/agents/daily-close-setting';
import { prisma } from '@/lib/db';
import { closeDailyReportForDate } from '@/lib/daily-reports';

export function saoPauloHour(now: Date) {
  return Number(new Intl.DateTimeFormat('en-US', { timeZone: 'America/Sao_Paulo', hour: '2-digit', hourCycle: 'h23' }).format(now));
}

/**
 * Closes today's team report when the hourly cron runs at the time chosen in the Darwin chat.
 * The midnight lifecycle cron still archives any day that was not closed.
 */
export async function closeDayIfScheduled(request: Request, now = new Date()) {
  const secret = process.env.CRON_SECRET;
  if (!secret || request.headers.get('authorization') !== `Bearer ${secret}`) return false;
  const closed = await forEachOrganization(() => closeCompanyDay(now));
  return closed.some(Boolean);
}

async function closeCompanyDay(now: Date) {
  try {
    const settings = await prisma.agentAutomationSettings.findUnique({
      where: { id: 'team' },
      select: { paused: true }
    });
    if (settings?.paused) return false;
    const closeTime = await readDailyCloseTime();
    if (!closeTime || saoPauloHour(now) !== Number(closeTime.slice(0, 2))) return false;
    return (await closeDailyReportForDate(now, 'system:darwin-daily-close', now)).created;
  } catch (error) {
    console.error('[cron/daily-close] Could not close the day on schedule', error);
    return false;
  }
}
