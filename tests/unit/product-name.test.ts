import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, test, vi } from 'vitest';

vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => undefined }) }));
vi.mock('@/lib/request-brand', () => ({ getRequestBrand: vi.fn(async () => null) }));
vi.mock('@/lib/device-accounts', () => ({ pageAccount: vi.fn(async () => '') }));

import { generateMetadata } from '../../app/layout';

const manifest = JSON.parse(readFileSync('public/manifest-v7.webmanifest', 'utf8'));

describe('one product name', () => {
  test('the browser tab and the installed app say Arvello Approach', async () => {
    const metadata = await generateMetadata();
    expect(metadata.title).toBe('Arvello Approach');
    expect(metadata.applicationName).toBe('Arvello Approach');
    expect(metadata.description).toBe('Plataforma comercial Arvello Approach');
    expect(metadata.appleWebApp).toMatchObject({ title: 'Arvello Approach' });
    expect(manifest).toMatchObject({ name: 'Arvello Approach', short_name: 'Arvello', description: 'Plataforma comercial Arvello Approach' });
  });

  test('every icon the app points to exists under the product name', async () => {
    const metadata = await generateMetadata();
    const icons = metadata.icons as { icon: { url: string }[]; apple: { url: string }[] };
    const urls = [...icons.icon, ...icons.apple].map((icon) => icon.url).concat(manifest.icons.map((icon: { src: string }) => icon.src));
    for (const url of urls) {
      expect(url).not.toContain('arvelo');
      expect(existsSync(`public${url.split('?')[0]}`), url).toBe(true);
    }
  });
});
