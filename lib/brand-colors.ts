/*
 * The colours a company chooses, turned into the variants that stay readable.
 * Pure: the server writes them into the first HTML and the preview reuses them.
 */

export const defaultBrandColor = '#a7d81a';

type Mode = 'dark' | 'light';

/** Kept in step with --ui-canvas and --ui-surface-1..3 (a test checks it). */
export const previewSurfaces: Record<Mode, string[]> = {
  dark: ['#000000', '#161618', '#222225', '#313135'],
  light: ['#f5f5f7', '#ffffff', '#ededf0', '#e5e5ea']
};

/** --ui-ink and --ui-ink-3 of each theme, and the plate a one-tone logo gets, for the preview. */
export const previewInks: Record<Mode, { ink: string; muted: string; plate: string }> = {
  dark: { ink: '#f5f5f7', muted: '#b4b4ba', plate: '#ffffff' },
  light: { ink: '#1d1d1f', muted: '#515156', plate: '#1d1d1f' }
};

/** Black or white, whichever reads on this colour: one of them always passes 4.5. */
export function inkOn(fill: string) {
  return contrast(fill, '#000000') >= contrast(fill, '#ffffff') ? '#000000' : '#ffffff';
}

/** Opacity of --ui-brand-soft, and how far a button must stand out from a card. */
const tint = { dark: 0.14, light: 0.22 };
const minimumFill = { dark: 2, light: 1.5 };

export function parseHexColor(value: unknown): string | null {
  return typeof value === 'string' && /^#[0-9a-f]{6}$/i.test(value) ? value.toLowerCase() : null;
}

const channels = (hex: string) => [1, 3, 5].map((start) => parseInt(hex.slice(start, start + 2), 16));

/** `amount` of `top` over `bottom`. */
function mix(top: string, bottom: string, amount: number) {
  const under = channels(bottom);
  return `#${channels(top).map((value, index) => Math.round(value * amount + under[index] * (1 - amount)).toString(16).padStart(2, '0')).join('')}`;
}

function luminance(hex: string) {
  const [r, g, b] = channels(hex).map((value) => value / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

export function contrast(a: string, b: string) {
  const [low, high] = [luminance(a), luminance(b)].sort((x, y) => x - y);
  return (high + 0.05) / (low + 0.05);
}

/** Same hue and saturation at another lightness (0 to 1), so navy stays blue instead of turning grey. */
function withLightness(color: string, lightness: (current: number) => number) {
  const [r, g, b] = channels(color).map((value) => value / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const current = (max + min) / 2;
  const saturation = max === min ? 0 : (max - min) / (1 - Math.abs(2 * current - 1));
  const hue = max === min ? 0 : max === r ? ((g - b) / (max - min) + 6) % 6 : max === g ? (b - r) / (max - min) + 2 : (r - g) / (max - min) + 4;
  const next = lightness(current);
  const chroma = saturation * Math.min(next, 1 - next);
  return `#${[0, 8, 4].map((offset) => {
    const k = (offset + hue * 2) % 12;
    return Math.round(255 * (next - chroma * Math.max(-1, Math.min(k - 3, 9 - k, 1)))).toString(16).padStart(2, '0');
  }).join('')}`;
}

/** The colour itself, or the closest step lighter (on black) or darker (on white) that passes. */
function adjust(color: string, mode: Mode, passes: (candidate: string) => boolean) {
  if (passes(color)) return color;
  const end = mode === 'dark' ? 1 : 0;
  for (let step = 1; step < 100; step += 1) {
    const candidate = withLightness(color, (current) => current + (end - current) * step / 100);
    if (passes(candidate)) return candidate;
  }
  return mode === 'dark' ? '#ffffff' : '#000000';
}

const readsOn = (color: string, backgrounds: string[]) => backgrounds.every((background) => contrast(color, background) >= 4.5);

function paletteFor(mode: Mode, primary: string, secondary: string | null) {
  const surfaces = previewSurfaces[mode];
  const card = surfaces[1];
  const fill = adjust(primary, mode, (candidate) => contrast(candidate, card) >= minimumFill[mode]);
  const onFill = inkOn(fill);
  // The black theme tints with the brand text, the light one with the fill (see globals.css).
  const text = adjust(primary, mode, (candidate) => readsOn(candidate,
    surfaces.flatMap((surface) => [surface, mix(mode === 'dark' ? candidate : fill, surface, tint[mode])])));
  return {
    fill,
    onFill,
    /** Hover mixes away from the label, so it can only gain contrast. */
    hoverMix: onFill === '#000000' ? '#ffffff' : '#000000',
    text,
    accent: secondary ? adjust(secondary, mode, (candidate) => readsOn(candidate, surfaces)) : null
  };
}

export type BrandPalette = Record<Mode, ReturnType<typeof paletteFor>>;

export function brandPalette(primary: string, secondary: string | null = null): BrandPalette {
  return { dark: paletteFor('dark', primary, secondary), light: paletteFor('light', primary, secondary) };
}

/**
 * The inputs declared in globals.css that this company changes. Empty for the default brand, and
 * only built from validated hex values.
 */
export function brandCssVariables(primary: string | null, secondary: string | null): Record<string, string> {
  const chosen = parseHexColor(primary);
  const accent = parseHexColor(secondary);
  const custom = chosen && chosen !== defaultBrandColor ? chosen : null;
  const { dark, light } = brandPalette(custom ?? defaultBrandColor, accent);
  return {
    ...(custom ? {
      '--brand-primary': dark.fill,
      '--brand-on-primary': dark.onFill,
      '--brand-hover-mix': dark.hoverMix,
      '--brand-primary-light': light.fill,
      '--brand-on-primary-light': light.onFill,
      '--brand-hover-mix-light': light.hoverMix,
      '--brand-text-dark': dark.text,
      '--brand-text-light': light.text
    } : {}),
    ...(accent ? {
      '--brand-accent-dark': dark.accent!,
      '--brand-accent-light': light.accent!,
      '--brand-eyebrow-dark': dark.accent!,
      '--brand-eyebrow-light': light.accent!
    } : {})
  };
}
