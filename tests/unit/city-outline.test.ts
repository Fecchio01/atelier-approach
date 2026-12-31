import { afterEach, describe, expect, test, vi } from 'vitest';

import { OsmRequestScheduler, createOsmSearchService, type ExternalBusiness } from '../../lib/osm';
import { insideCity, insideState, type CityOutline } from '../../lib/research/city-outline';

function place(address: string | null, longitude: number | null, latitude: number | null) {
  return { osmId: 'x', name: 'X', address, longitude, latitude } as ExternalBusiness;
}
// A square city with a hole (a town inside it) and an island.
const outline: CityOutline = {
  city: 'Rio de Janeiro',
  polygons: [
    [[[-43.4, -23], [-43.2, -23], [-43.2, -22.8], [-43.4, -22.8], [-43.4, -23]], [[-43.32, -22.92], [-43.28, -22.92], [-43.28, -22.88], [-43.32, -22.88], [-43.32, -22.92]]],
    [[[-43.15, -22.85], [-43.14, -22.85], [-43.14, -22.84], [-43.15, -22.84], [-43.15, -22.85]]]
  ]
};

describe('insideCity', () => {
  test('keeps the city and its islands and leaves the neighbours out', () => {
    expect(insideCity(place('Rua A, 1, Rio de Janeiro, RJ', -43.35, -22.95), outline)).toBe(true);
    expect(insideCity(place(null, -43.145, -22.845), outline)).toBe(true);
    expect(insideCity(place('Rua B, 2, Niterói, RJ', -43.1, -22.9), outline)).toBe(false);
    expect(insideCity(place('Rua C, 3', -43.3, -22.9), outline)).toBe(false);
  });

  test('on the border, the city written in the address decides', () => {
    expect(insideCity(place('Avenida Atlântica, 1, Rio de Janeiro, RJ', -43.1992, -22.9), outline)).toBe(true);
    expect(insideCity(place('Rua D, 4, Duque de Caxias, RJ', -43.1992, -22.9), outline)).toBe(false);
  });

  test('without an outline or a position nothing is thrown away', () => {
    expect(insideCity(place('Rua B, 2, Niterói, RJ', -43.1, -22.9), undefined)).toBe(true);
    expect(insideCity(place('Rua B, 2', null, null), outline)).toBe(true);
  });
});

describe('insideState', () => {
  test('leaves out the companies whose address names another state', () => {
    expect(insideState(place('Rua A, 1, Itaperuna, RJ, Brasil', null, null), 'Rio de Janeiro, RJ')).toBe(true);
    expect(insideState(place('Rua B, 2, Juiz de Fora, MG, Brasil', null, null), 'Rio de Janeiro, RJ')).toBe(false);
    expect(insideState(place('Rua B, 2, Juiz de Fora - MG, Brasil', null, null), 'Rio de Janeiro, RJ')).toBe(false);
  });

  test('a road named after another state does not count, and an address without a state stays', () => {
    expect(insideState(place('MG-050, 10, Mococa, SP, Brasil', null, null), 'São Paulo, SP')).toBe(true);
    expect(insideState(place('Rua C, 3, Itaperuna, Brasil', null, null), 'Rio de Janeiro, RJ')).toBe(true);
    expect(insideState(place(null, null, null), 'Rio de Janeiro, RJ')).toBe(true);
    expect(insideState(place('Rua B, 2, Juiz de Fora, MG', null, null), undefined)).toBe(true);
  });
});

describe('resolveSearchBounds outline', () => {
  afterEach(() => { vi.unstubAllGlobals(); });
  const found = (geojson: unknown) => vi.fn().mockImplementation(async () => new Response(JSON.stringify([{
    lat: '-22.9', lon: '-43.2', boundingbox: ['-23', '-22.8', '-43.4', '-43.1'], geojson
  }]), { status: 200 }));
  const service = () => createOsmSearchService({ scheduler: new OsmRequestScheduler({ minIntervalMs: 0 }) });
  const box = { west: -43.4, south: -23, east: -43.1, north: -22.8 };

  test('a city brings its outline', async () => {
    const fetchMock = found({ type: 'Polygon', coordinates: outline.polygons[0] });
    vi.stubGlobal('fetch', fetchMock);
    expect(await service().resolveSearchBounds('Rio de Janeiro, RJ', 'Rio de Janeiro')).toEqual({ ...box, outline: { city: 'Rio de Janeiro', polygons: [outline.polygons[0]] } });
    expect(String(fetchMock.mock.calls[0][0])).toContain('polygon_geojson=1');
  });

  test('a place known only as a point keeps the box, and a state does not ask for the outline', async () => {
    const fetchMock = found({ type: 'Point', coordinates: [-43.2, -22.9] });
    vi.stubGlobal('fetch', fetchMock);
    expect(await service().resolveSearchBounds('Distrito Federal, DF', 'Brasília')).toEqual(box);
    await service().resolveSearchBounds('Rio de Janeiro, RJ');
    expect(String(fetchMock.mock.calls[1][0])).not.toContain('polygon');
  });
});
