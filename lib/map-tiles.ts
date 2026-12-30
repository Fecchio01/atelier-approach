/*
 * Map images: Geoapify, chosen because its free plan allows commercial use without a card
 * (3,000 credits a day; a tile costs 0.25). The key is seen by the browser by nature, so it is
 * restricted to the site's address in the provider's panel.
 */

/** Read on the server at request time. Without it the map does not exist on screen. */
export function mapApiKey(env: Record<string, string | undefined> = process.env) {
  return env.GEOAPIFY_API_KEY?.trim() || null;
}

/** Muted styles, so the company's colour stands out on them. */
const styles = { dark: 'dark-matter', light: 'osm-bright-grey' } as const;

export type MapTheme = keyof typeof styles;

export function tileUrl(apiKey: string, theme: MapTheme, dense: boolean) {
  return `https://maps.geoapify.com/v1/tile/${styles[theme]}/{z}/{x}/{y}${dense ? '@2x' : ''}.png?apiKey=${encodeURIComponent(apiKey)}`;
}

/** Required by the provider's free plan and by OpenStreetMap: always visible on the map. */
export const tileAttribution = [
  'Powered by <a href="https://www.geoapify.com/" target="_blank" rel="noreferrer">Geoapify</a>',
  '<a href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">© OpenStreetMap contributors</a>',
  '<a href="https://openmaptiles.org/" target="_blank" rel="noreferrer">© OpenMapTiles</a>'
].join(' | ');
