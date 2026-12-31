import type { LogoTone } from './company-brand';

/** Whether the drawing would disappear on black ("dark") or on white ("light"). RGBA pixels. */
export function logoTone(data: Uint8ClampedArray): LogoTone {
  let clear = 0, dark = 0, light = 0, opaque = 0;
  for (let index = 0; index < data.length; index += 4) {
    if (data[index + 3] < 32) { clear += 1; continue; }
    opaque += 1;
    const brightness = (0.299 * data[index] + 0.587 * data[index + 1] + 0.114 * data[index + 2]) / 255;
    if (brightness < 0.3) dark += 1;
    else if (brightness > 0.75) light += 1;
  }
  // With its own background the logo already stands out from the page.
  if (!opaque || clear / (clear + opaque) < 0.05) return 'mixed';
  return dark / opaque > 0.6 ? 'dark' : light / opaque > 0.6 ? 'light' : 'mixed';
}
