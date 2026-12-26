/*
 * The base lists every unit of a company under the same name, and sometimes the same place twice.
 */
type Listing = { osmId: string; name: string; address?: string | null; latitude?: number | null; longitude?: number | null };

// Two records of one name closer than this are the same door.
const SAME_PLACE_METERS = 100;

const plain = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

function samePlace(first: Listing, second: Listing) {
  if (first.address && second.address && plain(first.address) === plain(second.address)) return true;
  if (typeof first.latitude !== 'number' || typeof first.longitude !== 'number'
    || typeof second.latitude !== 'number' || typeof second.longitude !== 'number') return false;
  const meters = Math.hypot(first.latitude - second.latitude, (first.longitude - second.longitude) * Math.cos(first.latitude * Math.PI / 180)) * 111_320;
  return meters <= SAME_PLACE_METERS;
}

/** Keeps the first record of each name and place; give it the list already in priority order. */
export function withoutRepeats<T extends Listing>(listings: T[]) {
  const kept = new Map<string, T[]>();
  return listings.filter((listing) => {
    const name = plain(listing.name);
    const same = kept.get(name) ?? [];
    if (same.some((other) => other.osmId === listing.osmId || samePlace(other, listing))) return false;
    kept.set(name, [...same, listing]);
    return true;
  });
}

/** Street (and number) for the companies whose name appears more than once. */
export function unitLabels(listings: Listing[]) {
  const counts = new Map<string, number>();
  for (const { name } of listings) counts.set(plain(name), (counts.get(plain(name)) ?? 0) + 1);
  const labels = new Map<string, string>();
  for (const { osmId, name, address } of listings) {
    if ((counts.get(plain(name)) ?? 0) < 2 || !address) continue;
    const [street, next] = address.split(',').map((part) => part.trim());
    labels.set(osmId, next && /^\d/.test(next) ? `${street}, ${next}` : street);
  }
  return labels;
}
