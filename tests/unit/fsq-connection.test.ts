import { beforeEach, describe, expect, test, vi } from 'vitest';

const duck = vi.hoisted(() => ({ create: vi.fn(), query: vi.fn() }));
vi.mock('@duckdb/node-api', () => ({ DuckDBInstance: { create: duck.create }, DuckDBConnection: class {} }));
vi.mock('node:fs/promises', () => ({ mkdir: async () => {} }));

import { searchFsqByNiche } from '../../lib/fsq-places';

const search = () => searchFsqByNiche({ niche: 'barbearia', bounds: { south: -24, north: -23, west: -47, east: -46 }, state: 'SP' }, 20);
const rows = { getRowObjectsJS: () => [] };

describe('the Foursquare connection', () => {
  beforeEach(() => {
    process.env.FSQ_PLACES_TOKEN = 'test-token';
    duck.query.mockReset().mockResolvedValue(rows);
    duck.create.mockReset().mockResolvedValue({ connect: async () => ({ run: async () => {}, interrupt: () => {}, runAndReadAll: duck.query }) });
  });

  test('survives a timeout and is dropped after any other failure', async () => {
    duck.query.mockReturnValueOnce(new Promise(() => {}));
    await expect(search()).rejects.toThrow('tempo limite');
    await search();
    expect(duck.create).toHaveBeenCalledTimes(1);

    duck.query.mockRejectedValueOnce(new Error('token expired'));
    await expect(search()).rejects.toThrow('token expired');
    await search();
    expect(duck.create).toHaveBeenCalledTimes(2);
  });
});
