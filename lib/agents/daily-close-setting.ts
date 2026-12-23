import { prisma } from '@/lib/db';

/*
 * The "dailyCloseTime" column is read and written with raw SQL on purpose: it is kept out of the
 * Prisma model so that a database still missing the column cannot break research or settings.
 */

/** Returns the chosen time, null when unset, or undefined when the database has no such column yet. */
export async function readDailyCloseTime(): Promise<string | null | undefined> {
  try {
    const rows = await prisma.$queryRaw<Array<{ dailyCloseTime: string | null }>>`
      SELECT "dailyCloseTime" FROM "AgentAutomationSettings" WHERE "id" = 'team'
    `;
    return rows[0]?.dailyCloseTime ?? null;
  } catch (error) {
    console.warn('[agents/daily-close] Could not read the daily close time', error instanceof Error ? error.message.slice(0, 200) : 'unknown error');
    return undefined;
  }
}

/** Returns false when the value could not be saved (for example, the column is missing). */
export async function writeDailyCloseTime(value: string | null): Promise<boolean> {
  try {
    const updated = await prisma.$executeRaw`
      UPDATE "AgentAutomationSettings" SET "dailyCloseTime" = ${value} WHERE "id" = 'team'
    `;
    return updated > 0;
  } catch (error) {
    console.warn('[agents/daily-close] Could not save the daily close time', error instanceof Error ? error.message.slice(0, 200) : 'unknown error');
    return false;
  }
}
