import { chooseDailyProspectingTarget, getSaoPauloDateKey } from '@/lib/research/autonomous';
import type { PreferredCity } from '@/lib/research/preferences';

/*
 * A day can hold several research campaigns, one per niche:
 *  - routine ones: "autonomous:DATE", "autonomous:DATE:2", ...
 *  - ones asked for in the chat: "autonomous:DATE:plan-..."
 * A saved niche such as "3x barbearia" means "3 of these every day".
 */
export function dailyKeyPrefix(dateKey = getSaoPauloDateKey()) {
  return `autonomous:${dateKey}`;
}

export function routineKey(dateKey: string, index: number) {
  return index === 0 ? dailyKeyPrefix(dateKey) : `${dailyKeyPrefix(dateKey)}:${index + 1}`;
}

export function isRoutineKey(key: string) {
  return /^autonomous:\d{4}-\d{2}-\d{2}(?::\d+)?$/.test(key);
}

export function parseNicheEntry(entry: string): { niche: string; count: number | null } {
  const match = entry.trim().match(/^(\d{1,2})\s*x\s+(.+)$/i);
  return match ? { niche: match[2].trim(), count: Number(match[1]) } : { niche: entry.trim(), count: null };
}

export function formatNicheEntry(niche: string, count?: number | null) {
  return count ? `${count}x ${niche}` : niche;
}

/** The preferred city of a date; the chosen cities take turns, one per day. */
export function preferredCity(dateKey: string, cities: PreferredCity[]) {
  if (!cities.length) return null;
  const day = Math.floor(Date.parse(`${dateKey}T12:00:00Z`) / 86_400_000);
  const { city, state } = cities[day % cities.length];
  return { city, region: `${city}, ${state}` };
}

/** What the routine searches on a date: every niche with its quantity, or one niche of the rotation. */
export function routineTargets(dateKey: string, niches: string[], dailyLimit: number, cities: PreferredCity[] = []) {
  const entries = niches.map(parseNicheEntry);
  const chosen = preferredCity(dateKey, cities);
  const place = (niche: string[]) => ({ ...chooseDailyProspectingTarget(dateKey, niche), ...chosen, lockCity: Boolean(chosen) });
  if (entries.some((entry) => entry.count !== null)) {
    return entries.map((entry) => ({ ...place([entry.niche]), count: Math.min(20, Math.max(1, entry.count ?? dailyLimit)) }));
  }
  return [{ ...place(niches), count: dailyLimit }];
}
