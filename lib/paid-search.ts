import { prisma, unscopedPrisma } from './db';
import { getSaoPauloDateKey } from './research/autonomous';
import { currentOrganizationId } from './tenant';

const DEFAULT_DAILY_LIMIT = 20;
// The routine makes one lookup per niche and a company keeps at most five, so it has its own
// allowance: whatever people search by hand cannot take it away.
const ROUTINE_DAILY_LIMIT = 5;
// Searches typed by hand also share one daily total, kept on a row that belongs to no company.
const DEFAULT_TOTAL_DAILY_LIMIT = 100;
const WHOLE_SYSTEM = '*';
// Message suggestions by the assistant, counted apart from searches.
const MESSAGE_DAILY_LIMIT = 30;

export const PAID_LIMIT_MESSAGE = 'O limite diário de buscas pagas da sua empresa foi atingido. Tente de novo amanhã.';

function configuredLimit(name: string, fallback: number) {
  const configured = process.env[name]?.trim();
  return configured && /^\d{1,6}$/.test(configured) ? Number(configured) : fallback;
}

/** One conditional UPDATE: simultaneous callers are queued by the database on the row. */
async function take(database: typeof unscopedPrisma, row: { organizationId?: string; day: string; bucket: string }, limit: number) {
  await database.paidSearchUsage.createMany({ data: [row], skipDuplicates: true });
  const taken = await database.paidSearchUsage.updateMany({ where: { ...row, count: { lt: limit } }, data: { count: { increment: 1 } } });
  return taken.count > 0;
}

/** Reserves one paid lookup for the current company today. False means there is none left. */
export async function takePaidSearch(bucket: 'manual' | 'routine' | 'message') {
  const day = getSaoPauloDateKey();
  if (bucket !== 'manual') {
    return take(prisma as typeof unscopedPrisma, { day, bucket }, bucket === 'routine' ? ROUTINE_DAILY_LIMIT : MESSAGE_DAILY_LIMIT);
  }
  const organization = await prisma.organization.findUnique({ where: { id: await currentOrganizationId() }, select: { onboardedAt: true } });
  if (!organization?.onboardedAt) return false;
  return await take(prisma as typeof unscopedPrisma, { day, bucket }, configuredLimit('PAID_SEARCH_DAILY_LIMIT', DEFAULT_DAILY_LIMIT))
    && take(unscopedPrisma, { organizationId: WHOLE_SYSTEM, day, bucket }, configuredLimit('PAID_SEARCH_TOTAL_DAILY_LIMIT', DEFAULT_TOTAL_DAILY_LIMIT));
}
