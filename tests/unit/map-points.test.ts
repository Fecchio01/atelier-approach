import { describe, expect, test } from 'vitest';

import { canSeparate, clusterPoints, hasLocation } from '../../lib/map-points';

const at = (id: string, latitude: number | null, longitude: number | null) => ({ id, latitude, longitude });
const located = (id: string, latitude: number, longitude: number) => ({ id, latitude, longitude });
const ids = (clusters: { items: { id: string }[] }[]) => clusters.map((cluster) => cluster.items.map((item) => item.id));

describe('which companies can go on the map', () => {
  test('a real coordinate counts', () => {
    expect(hasLocation(at('campinas', -22.9, -47.06))).toBe(true);
    // A single zero is a real place: the equator crosses Macapá.
    expect(hasLocation(at('macapa', 0, -51.06))).toBe(true);
  });

  test('missing, 0,0 and out of range count as no location', () => {
    for (const broken of [
      at('none', null, null), at('half', -22.9, null), at('null-island', 0, 0), at('lat', -91, 10),
      at('lng', 10, 181), at('nan', Number.NaN, 1), at('inf', 1, Number.POSITIVE_INFINITY)
    ]) expect(hasLocation(broken), broken.id).toBe(false);
    expect(hasLocation({})).toBe(false);
  });
});

describe('grouping nearby points', () => {
  // Roughly 100 m apart in Campinas, and a third one in São Paulo.
  const near = [located('a', -22.9, -47.06), located('b', -22.9009, -47.06), located('c', -23.55, -46.63)];

  test('points that would cover each other on screen become one group with all of them', () => {
    expect(ids(clusterPoints(near, 8))).toEqual([['a', 'b'], ['c']]);
  });

  test('zooming in pulls them apart', () => {
    expect(ids(clusterPoints(near, 18))).toEqual([['a'], ['b'], ['c']]);
  });

  test('a group stays on its first company, so two markers never overlap', () => {
    const [group] = clusterPoints(near, 8);
    expect([group.latitude, group.longitude]).toEqual([-22.9, -47.06]);
  });

  test('companies at the very same point cannot be separated; neighbours can', () => {
    expect(canSeparate([located('a', -22.9, -47.06), located('b', -22.9, -47.06)], 19)).toBe(false);
    expect(canSeparate(near.slice(0, 2), 19)).toBe(true);
  });

  test('every one of 500 points ends up in exactly one group, quickly', () => {
    const many = Array.from({ length: 500 }, (_, index) => located(String(index), -23 + (index % 25) * 0.01, -47 + Math.floor(index / 25) * 0.01));
    const started = performance.now();
    for (let zoom = 3; zoom <= 19; zoom += 1) {
      expect(clusterPoints(many, zoom).flatMap((cluster) => cluster.items)).toHaveLength(500);
    }
    expect(performance.now() - started).toBeLessThan(2000);
    expect(clusterPoints(many, 4)).toHaveLength(1);
    expect(clusterPoints(many, 18)).toHaveLength(500);
  });
});
