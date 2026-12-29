import { phoneToWhatsAppHref, toWhatsAppHref } from '@/lib/contact-links';

/** Search preferences chosen through the chat, plus the states needed to undo a change. */
export type ContactRequirement = 'whatsapp' | 'instagram' | 'website' | 'phone';
export type PreferredCity = { city: string; state: string };
export type SettingsSnapshot = {
  paused: boolean;
  prospectingEnabled: boolean;
  prospectingDailyLimit: number;
  prospectingTime: string;
  prospectingNiches: string[];
  dailyCloseTime: string | null;
  cities: PreferredCity[];
  require: ContactRequirement[];
  followUpDelayDays: number;
};
export type HistoryEntry = { before: SettingsSnapshot; plannedIds: string[] };
export type DarwinPreferences = { cities: PreferredCity[]; require: ContactRequirement[]; history: HistoryEntry[] };

export const MAX_UNDO_STEPS = 5;
/** Raised when the Foursquare rules change, so a short list of the day is filled again. */
export const FSQ_SEARCH_VERSION = 2;

export function parsePreferences(value: unknown): DarwinPreferences {
  const raw = value && typeof value === 'object' && !Array.isArray(value) ? value as Partial<DarwinPreferences> : {};
  return {
    cities: Array.isArray(raw.cities) ? raw.cities : [],
    require: Array.isArray(raw.require) ? raw.require : [],
    history: Array.isArray(raw.history) ? raw.history : []
  };
}

export function readRequirements(criteria: unknown): ContactRequirement[] {
  const value = criteria && typeof criteria === 'object' ? (criteria as { require?: unknown }).require : null;
  return Array.isArray(value) ? value as ContactRequirement[] : [];
}

export function isCityLocked(criteria: unknown) {
  return Boolean(criteria && typeof criteria === 'object' && (criteria as { lockCity?: unknown }).lockCity === true);
}

/**
 * A city named in a chat request is never left; the routine may go on to other cities.
 * Requests saved before `pinnedCity` existed are told apart by their key.
 */
export function isCityPinned(campaign: { criteria?: unknown; idempotencyKey?: string | null }) {
  const pinned = (campaign.criteria as { pinnedCity?: unknown } | null)?.pinnedCity;
  if (typeof pinned === 'boolean') return pinned;
  return isCityLocked(campaign.criteria) && Boolean(campaign.idempotencyKey?.includes(':plan-'));
}

export function meetsRequirements(
  business: { phone?: string | null; whatsapp?: string | null; instagram?: string | null; website?: string | null },
  requirements: ContactRequirement[]
) {
  return requirements.every((requirement) => requirement === 'whatsapp'
    ? Boolean(toWhatsAppHref(business.whatsapp) || phoneToWhatsAppHref(business.phone))
    : Boolean(business[requirement]));
}
