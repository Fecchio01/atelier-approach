/** Pure helpers for the research map. */

export type Located = { latitude: number; longitude: number };
export type Cluster<Item> = Located & { items: Item[] };

/** The smallest distance on screen between two markers: a finger-sized target (44px) and some air. */
const CLUSTER_RADIUS = 48;
/** Where Web Mercator ends. */
const MAX_LATITUDE = 85.0511;

/** 0,0 is what an empty field turns into, not a shop in the Atlantic. */
export function hasLocation<Item extends { latitude?: number | null; longitude?: number | null }>(item: Item): item is Item & Located {
  const { latitude, longitude } = item;
  return typeof latitude === 'number' && typeof longitude === 'number'
    && Math.abs(latitude) <= MAX_LATITUDE && Math.abs(longitude) <= 180
    && !(latitude === 0 && longitude === 0);
}

/** Position in screen pixels at a zoom level, the same projection the map draws with. */
function project({ latitude, longitude }: Located, zoom: number) {
  const size = 256 * 2 ** zoom;
  const sine = Math.sin(latitude * Math.PI / 180);
  return {
    x: (longitude + 180) / 360 * size,
    y: (0.5 - Math.log((1 + sine) / (1 - sine)) / (4 * Math.PI)) * size
  };
}

/**
 * Groups the points whose markers would cover each other. A group stays where its first item is
 * (the list's highest priority), so two markers are always at least `radius` apart.
 */
export function clusterPoints<Item extends Located>(items: readonly Item[], zoom: number, radius = CLUSTER_RADIUS): Cluster<Item>[] {
  // Only the neighbouring cells of a grid can hold a group within reach.
  const cells = new Map<string, Array<{ x: number; y: number; cluster: Cluster<Item> }>>();
  const clusters: Cluster<Item>[] = [];
  for (const item of items) {
    const { x, y } = project(item, zoom);
    const column = Math.floor(x / radius);
    const row = Math.floor(y / radius);
    let found: Cluster<Item> | undefined;
    for (let i = column - 1; !found && i <= column + 1; i += 1) {
      for (let j = row - 1; !found && j <= row + 1; j += 1) {
        found = cells.get(`${i}:${j}`)?.find((other) => Math.hypot(other.x - x, other.y - y) < radius)?.cluster;
      }
    }
    if (found) {
      found.items.push(item);
      continue;
    }
    const cluster = { latitude: item.latitude, longitude: item.longitude, items: [item] };
    clusters.push(cluster);
    const key = `${column}:${row}`;
    cells.set(key, [...(cells.get(key) ?? []), { x, y, cluster }]);
  }
  return clusters;
}

/** Whether zooming all the way in would show more than one marker; if not, the group is listed. */
export function canSeparate(items: readonly Located[], maxZoom: number) {
  return clusterPoints(items, maxZoom).length > 1;
}
