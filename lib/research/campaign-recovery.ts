import { fsqRule, isFsqEnabled } from '@/lib/fsq-places';
import { isApifyGooglePlacesEnabled } from '@/lib/research/apify-google-places';
import { AUTONOMOUS_CAMPAIGN_OWNER_ID, AUTONOMOUS_NATIONAL_SEARCH_VERSION, getSaoPauloDateKey } from '@/lib/research/autonomous';
import { readSearchTerms } from '@/lib/research/niche-terms';
import { FSQ_SEARCH_VERSION, isCityPinned } from '@/lib/research/preferences';
import { isRoutineKey } from '@/lib/research/daily-plan';

/** How many more times a short list is taken up again on its day. */
export const MAX_RESUME_ROUNDS = 6;
export const MAX_STALL_RESTARTS = 3;
export const STALLED_AFTER_MS = 30 * 60_000;
// The screen and the hourly job both ask for a new round.
const MIN_ROUND_INTERVAL_MS = 30 * 60_000;

export type ShortfallReason = 'SOURCE_DOWN' | 'EXHAUSTED' | 'PARTIAL';

/** Kept by every step and every new run of a campaign. */
export type RecoveryCheckpoint = {
  resumeRounds?: number;
  resumedAt?: string;
  stallRestarts?: number;
  dispatchRetryCount?: number;
  shortfall?: ShortfallReason;
};

type SourceCheckpoint = RecoveryCheckpoint & {
  fsqSearch?: number;
  fsqCities?: string[];
  fsqSkipped?: string[];
  fsqFailStreak?: number;
  fsqUnavailable?: boolean;
  geocoderUnavailable?: boolean;
  apifyAttempted?: boolean;
  apifyRunId?: string;
  apifyFailed?: boolean;
  paidLimitReached?: boolean;
  openBaseUnavailable?: boolean;
  nationalFallbackUsed?: boolean;
  nationalSearchVersion?: number;
  nationalCoverageLimitReached?: boolean;
  nationalAreaFailure?: boolean;
};

type CampaignPlace = {
  ownerId?: string; niche: string; region: string; city: string | null; maxCandidates: number;
  criteria: unknown; idempotencyKey?: string | null;
};

export function readRecovery(value: unknown): RecoveryCheckpoint {
  const raw = value && typeof value === 'object' && !Array.isArray(value) ? value as Record<string, unknown> : {};
  return {
    ...(typeof raw.resumeRounds === 'number' ? { resumeRounds: raw.resumeRounds } : {}),
    ...(typeof raw.resumedAt === 'string' ? { resumedAt: raw.resumedAt } : {}),
    ...(typeof raw.stallRestarts === 'number' ? { stallRestarts: raw.stallRestarts } : {}),
    ...(typeof raw.dispatchRetryCount === 'number' ? { dispatchRetryCount: raw.dispatchRetryCount } : {})
  };
}

export function readShortfall(checkpoint: unknown): ShortfallReason | null {
  const value = checkpoint && typeof checkpoint === 'object' ? (checkpoint as SourceCheckpoint).shortfall : null;
  return value === 'SOURCE_DOWN' || value === 'EXHAUSTED' || value === 'PARTIAL' ? value : null;
}

export function isStalled(campaign: { status: string; updatedAt: Date }, now = Date.now()) {
  return campaign.status === 'RUNNING' && now - campaign.updatedAt.getTime() >= STALLED_AFTER_MS;
}

/** What a new round can still ask without paying for the same Google lookup twice. */
export function hasSearchLeft(campaign: CampaignPlace, checkpoint: SourceCheckpoint) {
  if (isFsqEnabled() && fsqRule(campaign.niche, readSearchTerms(campaign.criteria)) && checkpoint.fsqSearch !== FSQ_SEARCH_VERSION) return true;
  if (isApifyGooglePlacesEnabled()) return !checkpoint.apifyAttempted || Boolean(checkpoint.apifyFailed && checkpoint.apifyRunId);
  return !isCityPinned(campaign)
    && !(checkpoint.nationalFallbackUsed && checkpoint.nationalSearchVersion === AUTONOMOUS_NATIONAL_SEARCH_VERSION);
}

/** Why a finished short list is not taken up again now, or null when it can be. */
export function resumeRefusal(campaign: CampaignPlace & { checkpoint: unknown }, now = Date.now()) {
  const checkpoint = (campaign.checkpoint ?? {}) as SourceCheckpoint;
  if (!hasSearchLeft(campaign, checkpoint)) return 'search_exhausted';
  if ((checkpoint.resumeRounds ?? 0) >= MAX_RESUME_ROUNDS) return 'rounds_exhausted';
  if (checkpoint.resumedAt && now - Date.parse(checkpoint.resumedAt) < MIN_ROUND_INTERVAL_MS) return 'resumed_recently';
  return null;
}

/** A new round asks the sources that failed again and gets its own allowance of cities. */
export function reopenedCheckpoint(value: unknown, now = Date.now()) {
  const stored = (value && typeof value === 'object' && !Array.isArray(value) ? value : {}) as Record<string, unknown> & SourceCheckpoint;
  const { fsqUnavailable, geocoderUnavailable, fsqAttempts, fsqCity, fsqRunCities, fsqCities, fsqSkipped, fsqFailStreak, openBaseUnavailable, shortfall, ...rest } = stored;
  const unread = Boolean(rest.apifyFailed && rest.apifyRunId);
  if (unread) {
    // The lookup was paid for; only its answer is asked again.
    delete rest.apifyFailed;
    delete rest.apifyCompleted;
    rest.apifyAttemptedAt = new Date(now).toISOString();
  }
  return {
    ...rest,
    areas: [],
    // A search finished under older rules starts over; an unfinished one skips the cities already answered.
    ...(fsqCities && (typeof stored.fsqSearch !== 'number' || stored.fsqSearch === FSQ_SEARCH_VERSION) ? { fsqCities } : {}),
    resumeRounds: (stored.resumeRounds ?? 0) + 1,
    resumedAt: new Date(now).toISOString()
  };
}

/** Tells a source that is down apart from a niche that ran out of companies. */
export function describeShortfall(campaign: CampaignPlace, checkpoint: SourceCheckpoint, found: number, now = new Date()): { reason: ShortfallReason; message: string } {
  const total = `encontrou ${found} de ${campaign.maxCandidates} empresas.`;
  // The next hour has to belong to the same day, which is the only one the hourly job looks at.
  const again = campaign.ownerId === AUTONOMOUS_CAMPAIGN_OWNER_ID && hasSearchLeft(campaign, checkpoint)
    && (checkpoint.resumeRounds ?? 0) < MAX_RESUME_ROUNDS
    && getSaoPauloDateKey(now) === getSaoPauloDateKey(new Date(now.getTime() + 60 * 60_000));
  const next = again ? ' Nova tentativa na próxima hora.' : ' As tentativas de hoje terminaram.';

  const down = [
    checkpoint.geocoderUnavailable ? 'o serviço que localiza as cidades' : checkpoint.fsqUnavailable ? 'o Foursquare' : null,
    checkpoint.apifyFailed ? 'o Google Maps' : null,
    checkpoint.openBaseUnavailable || checkpoint.nationalAreaFailure ? 'a base aberta de empresas' : null
  ].filter((name): name is string => name !== null);
  // Every message starts the same way, which is how the screen tells a final one from older texts.
  if (down.length) {
    const names = down.length > 1 ? `${down.slice(0, -1).join(', ')} e ${down.at(-1)}` : down[0];
    return { reason: 'SOURCE_DOWN', message: `O Darwin consultou as fontes disponíveis, mas ${names} não ${down.length > 1 ? 'responderam' : 'respondeu'}: ${total}${next}` };
  }

  if (checkpoint.paidLimitReached) {
    return { reason: 'PARTIAL', message: `O Darwin consultou as fontes disponíveis, mas o limite diário de buscas pagas no Google Maps foi atingido: ${total} As tentativas de hoje terminaram.` };
  }

  const cities = checkpoint.fsqCities?.length ?? 0;
  const where = checkpoint.nationalFallbackUsed ? 'em várias regiões do Brasil'
    : cities > 1 ? `em ${cities} cidades` : `em ${campaign.city ?? campaign.region}`;
  if (hasSearchLeft(campaign, checkpoint) || checkpoint.nationalCoverageLimitReached) {
    return { reason: 'PARTIAL', message: `O Darwin consultou as fontes ${where} e ${total}${next}` };
  }
  return { reason: 'EXHAUSTED', message: `O Darwin consultou as fontes ${where} e não há mais empresas novas deste nicho: ${total}` };
}

export type ShortfallExplanation = {
  reason: ShortfallReason | 'PAID_LIMIT' | 'STOPPED';
  title: string;
  /** What happens on its own from here; null when the title already says it. */
  next: string | null;
  /** Whether asking for a new round now would search anything. */
  canRetry: boolean;
};

const STOPPED_AUTOMATION = 'As automações estão pausadas: ele não tenta de novo até alguém retomar.';
const NO_MORE_TRIES = 'As tentativas de hoje terminaram.';

/** The same causes as `describeShortfall`, in the words the screen uses. */
export function explainShortfall(
  campaign: CampaignPlace & { status: string; error: string | null; checkpoint: unknown },
  found: number,
  { paused = false, routineEnabled = true, now = new Date() }: { paused?: boolean; routineEnabled?: boolean; now?: Date } = {}
): ShortfallExplanation | null {
  const stopped = paused || (!routineEnabled && isRoutineKey(campaign.idempotencyKey ?? ''));
  if (campaign.status === 'FAILED') {
    return { reason: 'STOPPED', title: campaign.error ?? 'A pesquisa parou antes de terminar.', next: stopped ? STOPPED_AUTOMATION : null, canRetry: false };
  }
  if (campaign.status !== 'COMPLETED' || found >= campaign.maxCandidates) return null;

  const checkpoint = (campaign.checkpoint ?? {}) as SourceCheckpoint;
  const refusal = resumeRefusal(campaign, now.getTime());
  const canRetry = !stopped && refusal === null;
  const sameDayNextHour = getSaoPauloDateKey(now) === getSaoPauloDateKey(new Date(now.getTime() + 60 * 60_000));
  const next = stopped ? STOPPED_AUTOMATION
    : !sameDayNextHour || refusal === 'search_exhausted' || refusal === 'rounds_exhausted' ? NO_MORE_TRIES
      : refusal === 'resumed_recently' ? 'O Darwin tentou há pouco e volta a procurar na próxima hora.'
        : 'O Darwin tenta de novo sozinho na próxima hora.';

  const down = [
    checkpoint.geocoderUnavailable ? 'o serviço que localiza as cidades'
      : checkpoint.fsqUnavailable || checkpoint.openBaseUnavailable || checkpoint.nationalAreaFailure ? 'uma das listas de empresas' : null,
    checkpoint.apifyFailed ? 'o Google Maps' : null
  ].filter((name): name is string => name !== null);
  if (down.length) {
    const names = down.join(' e ');
    return { reason: 'SOURCE_DOWN', title: `${names[0].toUpperCase()}${names.slice(1)} não ${down.length > 1 ? 'responderam' : 'respondeu'}.`, next, canRetry };
  }
  if (checkpoint.paidLimitReached) {
    return { reason: 'PAID_LIMIT', title: 'O limite de buscas pagas de hoje acabou.', next: stopped ? STOPPED_AUTOMATION : 'Amanhã o Darwin volta a pesquisar.', canRetry: false };
  }

  const cities = checkpoint.fsqCities?.length ?? 0;
  const where = checkpoint.nationalFallbackUsed ? 'em várias regiões do Brasil'
    : cities > 1 ? `em ${cities} cidades` : `em ${campaign.city ?? campaign.region}`;
  const exhausted = (readShortfall(checkpoint) ?? (hasSearchLeft(campaign, checkpoint) ? 'PARTIAL' : 'EXHAUSTED')) === 'EXHAUSTED';
  return exhausted
    ? { reason: 'EXHAUSTED', title: `Não há mais empresas novas de ${campaign.niche} ${where}.`, next: 'Para trazer outras, mude o nicho ou a cidade.', canRetry: false }
    : { reason: 'PARTIAL', title: `O Darwin ainda não terminou de procurar ${where}.`, next, canRetry };
}
