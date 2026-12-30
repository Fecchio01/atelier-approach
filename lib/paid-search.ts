import { prisma } from './db';
import { getSaoPauloDateKey } from './research/autonomous';

const DEFAULT_DAILY_LIMIT = 20;
// The routine makes one lookup per niche and a company keeps at most five, so it has its own
// allowance: whatever people search by hand cannot take it away.
const ROUTINE_DAILY_LIMIT = 5;
// Message suggestions by the assistant, counted apart from searches.
const MESSAGE_DAILY_LIMIT = 30;

export const PAID_LIMIT_MESSAGE = 'O limite diário de buscas pagas da sua empresa foi atingido. Tente de novo amanhã.';

function dailyLimit() {
  const configured = process.env.PAID_SEARCH_DAILY_LIMIT?.trim();
  return configured && /^\d{1,6}$/.test(configured) ? Number(configured) : DEFAULT_DAILY_LIMIT;
}

/** Reserves one paid lookup for the current company today. False means there is none left. */
export async function takePaidSearch(bucket: 'manual' | 'routine' | 'message') {
  const limit = bucket === 'manual' ? dailyLimit() : bucket === 'routine' ? ROUTINE_DAILY_LIMIT : MESSAGE_DAILY_LIMIT;
  const day = getSaoPauloDateKey();
  await prisma.paidSearchUsage.createMany({ data: [{ day, bucket }], skipDuplicates: true });
  // One conditional UPDATE: simultaneous callers are queued by the database on the row.
  const taken = await prisma.paidSearchUsage.updateMany({ where: { day, bucket, count: { lt: limit } }, data: { count: { increment: 1 } } });
  return taken.count > 0;
}
