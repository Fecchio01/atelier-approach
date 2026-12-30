import { readFileSync } from 'node:fs';
import { describe, expect, test } from 'vitest';

import { followsTheme, parseTheme, themeViewport } from '../../lib/theme';

const css = readFileSync('app/globals.css', 'utf8');

/** Declarations of the first rule that follows a marker comment. */
function tokens(marker: string) {
  const block = css.split(`/* theme:${marker} */`)[1]?.match(/\{([^{}]*)\}/)?.[1] ?? '';
  return Object.fromEntries([...block.matchAll(/(--[\w-]+):\s*([^;]+);/g)].map(([, name, value]) => [name, value.trim()]));
}

function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5].map((start) => parseInt(hex.slice(start, start + 2), 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
const ratio = (a: string, b: string) => {
  const [dark, light] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (light + 0.05) / (dark + 0.05);
};

describe('theme choice', () => {
  test('defaults to black and ignores unknown values', () => {
    expect(parseTheme(undefined)).toBe('dark');
    expect(parseTheme('purple')).toBe('dark');
    expect(parseTheme('light')).toBe('light');
    expect(parseTheme('auto')).toBe('auto');
  });

  test('tells the browser chrome which colour to use before the page paints', () => {
    expect(themeViewport('dark')).toEqual({ themeColor: '#000000', colorScheme: 'dark' });
    expect(themeViewport('light')).toEqual({ themeColor: '#f5f5f7', colorScheme: 'light' });
    expect(themeViewport('auto').colorScheme).toBe('light dark');
  });

  test('only converted screens leave the black scope', () => {
    expect(followsTheme('/equipe')).toBe(true);
    expect(followsTheme('/configuracoes')).toBe(true);
    expect(followsTheme('/equipe/pessoa')).toBe(true);
    expect(followsTheme('/equipes')).toBe(false);
    for (const screen of ['/', '/painel', '/metas', '/pesquisa', '/agentes', '/financeiro', '/relatorios']) expect(followsTheme(screen)).toBe(true);
    // An address with no screen of its own still keeps the black scope.
    expect(followsTheme('/pagina-que-nao-existe')).toBe(false);
  });
});

describe('colour tokens', () => {
  const surfaces = ['--ui-canvas', '--ui-surface-1', '--ui-surface-2', '--ui-surface-3'];
  const texts = ['--ui-ink', '--ui-ink-2', '--ui-ink-3', '--ui-ink-4', '--ui-danger', '--ui-warning', '--ui-success', '--ui-info'];

  for (const mode of ['dark', 'light'] as const) {
    test(`every text tone and status colour is readable on every surface (${mode})`, () => {
      const set = tokens(mode);
      const weak = surfaces.flatMap((surface) => texts
        .map((text) => ({ pair: `${text} on ${surface}`, value: ratio(set[text], set[surface]) }))
        .filter(({ value }) => !(value >= 4.5)));
      expect(weak).toEqual([]);
    });
  }

  test('automatic mode paints exactly the same light colours as the light choice', () => {
    expect(Object.keys(tokens('light')).length).toBeGreaterThan(15);
    expect(tokens('auto-light')).toEqual(tokens('light'));
  });

  test('the entry screens paint the product colours whatever company is signed in', () => {
    const defaults = tokens('inputs');
    const forced = tokens('entry');
    expect(Object.keys(forced).sort()).toEqual([...Object.keys(defaults), '--brand-eyebrow-dark', '--brand-eyebrow-light'].sort());
    for (const [name, value] of Object.entries(defaults)) expect(forced[name]).toBe(`${value} !important`);
    expect(forced['--brand-eyebrow-dark']).toBe('initial !important');
  });

  test('success does not follow the brand colour', () => {
    for (const mode of ['dark', 'light']) expect(tokens(mode)['--ui-success']).toMatch(/^#/);
  });
});
