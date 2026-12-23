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
  try {
    const settings = await prisma.agentAutomationSettings.findUnique({
      where: { id: 'team' },
      select: { paused: true, dailyCloseTime: true }
    });
    if (!settings?.dailyCloseTime || settings.paused) return false;
    if (saoPauloHour(now) !== Number(settings.dailyCloseTime.slice(0, 2))) return false;
    return (await closeDailyReportForDate(now, 'system:darwin-daily-close', now)).created;
  } catch (error) {
    console.error('[cron/daily-close] Could not close the day on schedule', error);
    return false;
  }
}
