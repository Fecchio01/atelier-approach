import { describe, expect, test } from 'vitest';

import { mapApiKey, tileUrl } from '../../lib/map-tiles';

describe('the map service', () => {
  test('without a key there is no map', () => {
    expect(mapApiKey({})).toBeNull();
    expect(mapApiKey({ GEOAPIFY_API_KEY: '   ' })).toBeNull();
    expect(mapApiKey({ GEOAPIFY_API_KEY: ' abc123 ' })).toBe('abc123');
  });

  test('each theme has its images, in the sharp size on a dense screen', () => {
    expect(tileUrl('k', 'dark', false)).toBe('https://maps.geoapify.com/v1/tile/dark-matter/{z}/{x}/{y}.png?apiKey=k');
    expect(tileUrl('k', 'light', true)).toBe('https://maps.geoapify.com/v1/tile/osm-bright-grey/{z}/{x}/{y}@2x.png?apiKey=k');
  });

  test('a key with odd characters does not break the address', () => {
    expect(tileUrl('a&b {z}', 'dark', false)).toContain('?apiKey=a%26b%20%7Bz%7D');
  });
});
