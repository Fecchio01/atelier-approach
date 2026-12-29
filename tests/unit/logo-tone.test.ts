import { describe, expect, test } from 'vitest';

import { logoTone } from '../../lib/logo-tone';

/** RGBA pixels: `count` of each given colour. */
const pixels = (...groups: [number, [number, number, number, number]][]) =>
  new Uint8ClampedArray(groups.flatMap(([count, rgba]) => Array.from({ length: count }, () => rgba).flat()));

describe('logo tone', () => {
  test('a black or a white drawing on transparency needs a plate on one of the themes', () => {
    expect(logoTone(pixels([50, [0, 0, 0, 0]], [50, [10, 20, 60, 255]]))).toBe('dark');
    expect(logoTone(pixels([50, [0, 0, 0, 0]], [50, [255, 255, 255, 255]]))).toBe('light');
  });

  test('a logo with its own background or with mid colours is left alone', () => {
    expect(logoTone(pixels([100, [0, 0, 0, 255]]))).toBe('mixed');
    expect(logoTone(pixels([50, [0, 0, 0, 0]], [50, [220, 40, 40, 255]]))).toBe('mixed');
    expect(logoTone(pixels([50, [0, 0, 0, 0]]))).toBe('mixed');
  });
});
