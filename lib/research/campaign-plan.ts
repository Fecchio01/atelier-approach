import { fsqRule, isFsqEnabled } from '@/lib/fsq-places';
import { isApifyGooglePlacesEnabled } from '@/lib/research/apify-google-places';
import { resolveProspectSearchPlan } from '@/lib/research/search-service';
import { withTimeout } from '@/lib/with-timeout';

const PLAN_TIMEOUT_MS = 15_000;

/**
 * The areas only guide the open base. When they cannot be prepared, a campaign that has another
 * source starts without them.
 */
export async function planCampaignAreas(input: { niche: string; region: string; city?: string; maxAreas: number }) {
  const { niche, ...place } = input;
  try {
    const plan = await withTimeout(resolveProspectSearchPlan(place), PLAN_TIMEOUT_MS, 'O preparo das áreas excedeu o tempo limite.');
    if (plan.areas.length) return { areas: plan.areas, release: plan.release as string | null };
    throw new Error('Nenhuma área de pesquisa válida foi encontrada.');
  } catch (error) {
    if (!isApifyGooglePlacesEnabled() && !(isFsqEnabled() && fsqRule(niche))) throw error;
    console.error('[research] Areas could not be planned; the other sources go on', {
      error: error instanceof Error ? { name: error.name, message: error.message.slice(0, 200) } : { message: String(error) }
    });
    return { areas: [], release: null };
  }
}
