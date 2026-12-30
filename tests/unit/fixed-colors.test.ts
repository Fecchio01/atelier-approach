import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, test } from 'vitest';

/*
 * Screens paint with the names declared in app/globals.css (bg-surface-1, text-ink-3, brand...),
 * so black, light and every company colour work everywhere. These are the only places that may
 * write a colour, and why.
 */
const allowed: Record<string, string> = {
  'app/globals.css': 'the base itself',
  'lib/brand-colors.ts': 'the base of the company colours',
  'lib/theme.ts': 'browser chrome colour, needed before any CSS (copy of --ui-canvas)',
  'public/manifest-v7.webmanifest': 'installed app manifest: read outside the page, cannot use variables',
  'components/darwin-avatar.tsx': 'Darwin has its own colours',
  'components/darwin-model-scene.tsx': 'Darwin 3D materials',
  'app/p/[code]/page.tsx': 'public proposal page: always white paper, whatever the theme',
  'components/proposal-sheet.tsx': 'the proposal as printed: white paper',
  'lib/proposals/colors.ts': 'colours of the printed proposal',
  'lib/proposals/pdf.ts': 'proposal PDF file',
  'lib/report-pdf.ts': 'report PDF file',
  'lib/email-messages.ts': 'e-mail: read by mail programs, not by the app',
  'components/research-map.css': 'ring of the map points, over map tiles that have no theme',
  'components/profile-form.tsx': 'background written into the stored photo (JPEG has no transparency)',
  'lib/company-branding.ts': 'fallback picture drawn inside an image'
};

const fixed = /#(?:[0-9a-f]{8}|[0-9a-f]{6}|[0-9a-f]{3,4})(?![\w-])|\b(?:rgba?|hsla?|oklch|oklab)\((?!var)|\b(?:text|bg|border(?:-[trblxy])?|ring|fill|stroke|from|via|to|divide|outline|shadow|decoration|accent|caret|placeholder)-(?:white|black|(?:slate|gray|zinc|neutral|stone|red|orange|amber|yellow|lime|green|emerald|teal|cyan|sky|blue|indigo|violet|purple|fuchsia|pink|rose)-\d{2,3})\b|:\s*['"](?:white|black)['"]/gi;
// The old look: its variables, classes and the scope that kept unconverted screens black.
const oldLook = /--atelier-|data-atelier|data-theme-legacy|\batelier-(?!approach\b)[a-z]|followsTheme/g;

function files(folder: string): string[] {
  return readdirSync(folder).flatMap((name) => {
    const path = join(folder, name);
    if (name.startsWith('.')) return [];
    return statSync(path).isDirectory() ? files(path) : [path];
  });
}

const sources = [...files('app'), ...files('components'), ...files('lib'), 'public/manifest-v7.webmanifest']
  .filter((path) => /\.(tsx?|css|webmanifest)$/.test(path));

const offences = (pattern: RegExp, paths: string[]) => paths.flatMap((path) => readFileSync(path, 'utf8').split('\n')
  .flatMap((line, index) => (line.match(pattern) ?? []).map((found) => `${path}:${index + 1} ${found}`)));

describe('one set of colours', () => {
  test('no colour is written outside the base and the listed exceptions', () => {
    expect(offences(fixed, sources.filter((path) => !(path in allowed)))).toEqual([]);
  });

  test('nothing is left of the old look', () => {
    expect(offences(oldLook, sources)).toEqual([]);
  });

  test('every exception still writes a colour', () => {
    expect(Object.keys(allowed).filter((path) => !offences(fixed, [path]).length)).toEqual([]);
  });
});
