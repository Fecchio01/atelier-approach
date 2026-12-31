import type { ExternalBusiness } from '@/lib/osm';

type Ring = number[][];
/** The real border of a city. Each polygon is its outer ring followed by its holes. */
export type CityOutline = { city: string; polygons: Ring[][] };

// The outline is simplified and the sea front is drawn loosely: about 150 m around it is "the border".
const BORDER_DEGREES = 0.0015;

const plain = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();

export function readCityOutline(city: string, geojson: unknown): CityOutline | null {
  const { type, coordinates } = (geojson ?? {}) as { type?: string; coordinates?: unknown };
  if (!Array.isArray(coordinates) || !coordinates.length) return null;
  if (type === 'Polygon') return { city, polygons: [coordinates as Ring[]] };
  return type === 'MultiPolygon' ? { city, polygons: coordinates as Ring[][] } : null;
}

/**
 * A search runs over the rectangle around the city, which also covers its neighbours.
 * Without an outline or a position there is nothing to judge by, so the company stays.
 */
export function insideCity(business: Pick<ExternalBusiness, 'address' | 'latitude' | 'longitude'>, outline: CityOutline | null | undefined) {
  const { address, latitude, longitude } = business;
  if (!outline || typeof latitude !== 'number' || typeof longitude !== 'number') return true;
  if (outline.polygons.some((rings) => rings.some((ring) => nearRing(longitude, latitude, ring)))) {
    return !address || plain(address).includes(plain(outline.city));
  }
  return outline.polygons.some(([outer, ...holes]) => insideRing(longitude, latitude, outer)
    && !holes.some((hole) => insideRing(longitude, latitude, hole)));
}

const STATES = new Set('AC AL AP AM BA CE DF ES GO MA MT MS MG PA PB PR PE PI RJ RN RS RO RR SC SP SE TO'.split(' '));

/**
 * The rectangle around a state also covers its neighbours. The address already names the state,
 * so the last one written in it decides; without one the company stays.
 */
export function insideState(business: Pick<ExternalBusiness, 'address'>, region: string | null | undefined) {
  const wanted = region?.split(',').at(-1)?.trim() ?? '';
  if (!STATES.has(wanted)) return true;
  const written = (business.address ?? '').split(/[,\-–/]/).map((part) => part.trim()).filter((part) => STATES.has(part)).at(-1);
  return !written || written === wanted;
}

function insideRing(x: number, y: number, ring: Ring) {
  let inside = false;
  for (let current = 0, previous = ring.length - 1; current < ring.length; previous = current++) {
    const [x1, y1] = ring[current];
    const [x2, y2] = ring[previous];
    if ((y1 > y) !== (y2 > y) && x < (x2 - x1) * (y - y1) / (y2 - y1) + x1) inside = !inside;
  }
  return inside;
}

function nearRing(x: number, y: number, ring: Ring) {
  return ring.some(([x1, y1], index) => {
    const [x2, y2] = ring[(index + 1) % ring.length];
    const length = (x2 - x1) ** 2 + (y2 - y1) ** 2;
    const along = length ? Math.max(0, Math.min(1, ((x - x1) * (x2 - x1) + (y - y1) * (y2 - y1)) / length)) : 0;
    return Math.hypot(x - x1 - along * (x2 - x1), y - y1 - along * (y2 - y1)) <= BORDER_DEGREES;
  });
}
