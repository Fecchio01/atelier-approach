import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';

import { brandCssVariables, brandPalette, defaultBrandColor, parseHexColor, previewSurfaces } from '../../lib/brand-colors';

function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map((start) => parseInt(hex.slice(start, start + 2), 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
const ratio = (a: string, b: string) => {
  const [dark, light] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (light + 0.05) / (dark + 0.05);
};
const over = (top: string, bottom: string, alpha: number) => `#${[1, 3, 5].map((start) =>
  Math.round(parseInt(top.slice(start, start + 2), 16) * alpha + parseInt(bottom.slice(start, start + 2), 16) * (1 - alpha)).toString(16).padStart(2, '0')).join('')}`;

const css = readFileSync('app/globals.css', 'utf8');
const token = (mode: string, name: string) => css.split(`/* theme:${mode} */`)[1]!.match(new RegExp(`${name}:\\s*(#[0-9a-f]{6})`))![1];
const surfaces = (mode: 'dark' | 'light') => ['--ui-canvas', '--ui-surface-1', '--ui-surface-2', '--ui-surface-3'].map((name) => token(mode, name));

const extremes = ['#000000', '#ffffff', '#111111', '#f5f5f7', '#161618', '#001a66', '#0000ff', '#ffff00', '#ff0000', '#00ff00', '#777777', '#7f7f7f', '#767676', '#a7d81a', '#ff00ff', '#3a0ca3', '#fefefe'];

describe('accepted colours', () => {
  test('only a plain six digit hex goes through, so nothing else reaches the CSS', () => {
    expect(parseHexColor('#1A2B3C')).toBe('#1a2b3c');
    for (const bad of ['red', '#fff', '#12345', '#1234567', 'url(x)', '#000000;color:red', '</style>', '', null, undefined, 12]) expect(parseHexColor(bad)).toBeNull();
  });
});

describe('readable variants', () => {
  test('the preview uses the same surfaces as the stylesheet', () => {
    expect(previewSurfaces.dark).toEqual(surfaces('dark'));
    expect(previewSurfaces.light).toEqual(surfaces('light'));
  });

  for (const mode of ['dark', 'light'] as const) {
    test(`text in the brand colour reads at 4.5 on every surface and tint (${mode})`, () => {
      const weak: string[] = [];
      for (const color of extremes) {
        const { [mode]: set } = brandPalette(color, color);
        const soft = mode === 'dark' ? over(set.text, '#000000', 1) : set.fill;
        for (const surface of surfaces(mode)) {
          const tinted = over(soft, surface, mode === 'dark' ? 0.14 : 0.22);
          for (const background of [surface, tinted]) {
            if (ratio(set.text, background) < 4.5) weak.push(`${color} text ${set.text} on ${background}`);
          }
          if (ratio(set.accent!, surface) < 4.5) weak.push(`${color} accent ${set.accent} on ${surface}`);
        }
      }
      expect(weak).toEqual([]);
    });

    test(`the button label reads at 4.5, at rest and pressed (${mode})`, () => {
      const weak = extremes.flatMap((color) => {
        const set = brandPalette(color)[mode];
        const hover = over(set.hoverMix, set.fill, 0.1);
        return [set.fill, hover].filter((fill) => ratio(set.onFill, fill) < 4.5).map((fill) => `${color}: ${set.onFill} on ${fill}`);
      });
      expect(weak).toEqual([]);
    });
  }

  test('the button never disappears into the page', () => {
    for (const color of extremes) {
      const { dark, light } = brandPalette(color);
      expect(ratio(dark.fill, token('dark', '--ui-surface-1')), color).toBeGreaterThanOrEqual(2);
      expect(ratio(light.fill, token('light', '--ui-surface-1')), color).toBeGreaterThanOrEqual(1.5);
    }
  });

  test('a colour that already works is kept as chosen', () => {
    const { dark, light } = brandPalette('#2563eb');
    expect(dark.fill).toBe('#2563eb');
    expect(light.fill).toBe('#2563eb');
    expect(light.text).not.toBe(dark.text);
  });
});

describe('variables written on <html>', () => {
  test('the default brand writes nothing, leaving the stylesheet as it is', () => {
    expect(brandCssVariables(null, null)).toEqual({});
    expect(brandCssVariables(defaultBrandColor, null)).toEqual({});
  });

  test('a chosen colour sets the brand inputs', () => {
    const variables = brandCssVariables('#001a66', null);
    expect(variables['--brand-primary']).toBe(brandPalette('#001a66').dark.fill);
    expect(variables['--brand-text-light']).toBe(brandPalette('#001a66').light.text);
    expect(variables['--brand-accent-dark']).toBeUndefined();
  });

  test('a secondary colour adds the accent, even over the default primary', () => {
    const variables = brandCssVariables(null, '#ff8800');
    expect(variables['--brand-primary']).toBeUndefined();
    expect(variables['--brand-accent-dark']).toBe(brandPalette(defaultBrandColor, '#ff8800').dark.accent);
    expect(variables['--brand-accent-light']).toBeDefined();
  });
});
