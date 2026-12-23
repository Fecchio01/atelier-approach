import { prisma } from '@/lib/db';

/** Returns the chosen time, null when unset, or undefined when it could not be read. */
export async function readDailyCloseTime(): Promise<string | null | undefined> {
  try {
    const settings = await prisma.agentAutomationSettings.findUnique({ where: { id: 'team' }, select: { dailyCloseTime: true } });
    return settings?.dailyCloseTime ?? null;
  } catch (error) {
    console.warn('[agents/daily-close] Could not read the daily close time', error instanceof Error ? error.message.slice(0, 200) : 'unknown error');
    return undefined;
  }
}
