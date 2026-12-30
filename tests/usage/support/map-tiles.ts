import { deflateSync, crc32 } from 'node:zlib';
import type { Page } from '@playwright/test';

/** A made-up map image: streets on a flat ground, so captures read like a map. Nothing is downloaded. */
function tile(dark: boolean) {
  const size = 256;
  const ground = dark ? [28, 30, 34] : [232, 232, 228];
  const street = dark ? [52, 56, 62] : [255, 255, 255];
  const rows = Buffer.alloc((size * 3 + 1) * size);
  for (let y = 0; y < size; y += 1) {
    for (let x = 0; x < size; x += 1) {
      const road = x % 64 < 4 || y % 96 < 5 || Math.abs(x - y) < 4;
      rows.set(road ? street : ground, y * (size * 3 + 1) + 1 + x * 3);
    }
  }
  const chunk = (type: string, data: Buffer) => {
    const body = Buffer.concat([Buffer.from(type), data]);
    const length = Buffer.alloc(4); length.writeUInt32BE(data.length);
    const sum = Buffer.alloc(4); sum.writeUInt32BE(crc32(body));
    return Buffer.concat([length, body, sum]);
  };
  const header = Buffer.from([0, 0, 1, 0, 0, 0, 1, 0, 8, 2, 0, 0, 0]);
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', header), chunk('IDAT', deflateSync(rows)), chunk('IEND', Buffer.alloc(0))]);
}

/** Answers for the map provider and records what was asked of it. */
export async function simulateMapProvider(page: Page, { failing = false } = {}) {
  const asked: { url: string; referer: string | undefined }[] = [];
  const images = { dark: tile(true), light: tile(false) };
  const state = { failing };
  await page.route('https://maps.geoapify.com/**', async (route) => {
    asked.push({ url: route.request().url(), referer: route.request().headers().referer });
    if (state.failing) return route.abort();
    return route.fulfill({ contentType: 'image/png', body: images[route.request().url().includes('/dark-matter/') ? 'dark' : 'light'] });
  });
  return { asked, state };
}
