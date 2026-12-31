import type { ExternalBusiness } from '@/lib/osm';
import { normalizePublishedPhone } from '@/lib/contact-links';

// Sources place the same address some hundred metres apart; a street name repeats in other cities.
const SAME_ADDRESS_DEGREES = 0.02;
const SAME_PHONE_DEGREES = 0.01;
const SAME_SPOT_DEGREES = 0.00025;

export function normalizeCandidateName(value: string) {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLocaleLowerCase('pt-BR')
    .replace(/[^a-z0-9]+/g, ' ').trim();
}

/** A number that belongs to one place; 0800 and the like are shared by a whole chain. */
export function ownPhone(value: string | null | undefined) {
  const phone = normalizePublishedPhone(value);
  return phone?.startsWith('+') ? phone : null;
}

/** Street and number, the part every source writes: "R. das Flores, 100 - Centro" is "rua das flores 100". */
export function addressKey(value: string | null | undefined) {
  const address = normalizeCandidateName(value ?? '').replace(/^r /, 'rua ').replace(/^av /, 'avenida ')
    .replace(/^(estr|est) /, 'estrada ').replace(/^rod /, 'rodovia ').replace(/^(tv|trav) /, 'travessa ')
    .replace(/^al /, 'alameda ').replace(/^(pc|pca) /, 'praca ');
  if (!address) return null;
  return address.match(/^\D+?\d+/)?.[0] ?? address;
}

/** Keeps the first record of each company; put the best documented ones first. */
export function withoutRepeatedPlaces<T extends ExternalBusiness>(businesses: T[], earlier: ExternalBusiness[] = []): T[] {
  const byName = new Map<string, ExternalBusiness[]>();
  const sameName = (business: ExternalBusiness) => {
    const name = normalizeCandidateName(business.name);
    const known = byName.get(name) ?? [];
    byName.set(name, known);
    return known;
  };
  for (const business of earlier) sameName(business).push(business);
  return businesses.filter((business) => {
    const known = sameName(business);
    if (known.some((other) => samePlace(other, business))) return false;
    known.push(business);
    return true;
  });
}

function samePlace(first: ExternalBusiness, second: ExternalBusiness) {
  if (typeof first.latitude !== 'number' || typeof first.longitude !== 'number'
    || typeof second.latitude !== 'number' || typeof second.longitude !== 'number') return false;
  const apart = Math.max(Math.abs(first.latitude - second.latitude), Math.abs(first.longitude - second.longitude));
  if (apart < SAME_SPOT_DEGREES) return true;
  const street = addressKey(first.address);
  if (apart < SAME_ADDRESS_DEGREES && street && /\d/.test(street) && street === addressKey(second.address)) return true;
  const phone = ownPhone(first.phone);
  return apart < SAME_PHONE_DEGREES && phone !== null && phone === ownPhone(second.phone);
}
