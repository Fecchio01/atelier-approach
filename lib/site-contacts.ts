import { toWhatsAppHref } from './contact-links';
import type { ExternalBusiness } from './osm';
import { readLimitedText, safeHttpUrl } from './prospect-enrichment';
import { safeFetch } from './safe-fetch';

const FETCH_TIMEOUT_MS = 4_000;
const MAX_REDIRECTS = 3;
const SOCIAL_HOSTS = /(^|\.)(instagram\.com|facebook\.com|linkedin\.com|linktr\.ee|wa\.me|whatsapp\.com)$/;

type Page = { url: string; html: string };
// Patterns over a whole page stop at the next "<" or quote: the time they take grows with its size only.
export type SiteUnit = { latitude: number; longitude: number; whatsapp: string };
export type SiteContacts = {
  url: string; title: string; instagram: string | null; whatsapps: Array<{ label: string; href: string }>;
  // Each map link on the page with the number published right after it.
  places: Array<{ map: string; whatsapp: string }>;
  image?: string | null;
  // Filled once the map links are located; `locations` counts them even without a number.
  units?: SiteUnit[]; unitsUrl?: string; locations?: number;
};

// A record this close to the unit's own map pin is that unit.
const SAME_UNIT_METERS = 1_200;
const MAX_MAP_LINKS = 8;
// A listing of the same brand without a site, this close to a listed unit, is a leftover of it.
const LEFTOVER_METERS = 2_000;
const MAP_LINK = /^https:\/\/(maps\.app\.goo\.gl\/|goo\.gl\/maps\/|(www\.)?google\.[a-z.]+\/maps\/)/i;

const host = (url: string) => new URL(url).hostname.toLowerCase().replace(/^www\./, '');
const plain = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
const decode = (value: string) => value
  .replace(/&#(\d+);/g, (_, code) => String.fromCodePoint(Number(code)))
  .replace(/&([a-z])(?:acute|grave|circ|tilde|cedil|uml);/gi, '$1')
  .replace(/&amp;/g, '&');

// Redirects are followed only inside the same site, so a listed website cannot send the server elsewhere.
async function fetchPage(website: string): Promise<Page | null> {
  let url = safeHttpUrl(website);
  for (let hop = 0; url && hop <= MAX_REDIRECTS; hop += 1) {
    const name = new URL(url).hostname;
    if (!name.includes('.') || /^[\d.]+$/.test(name) || name.startsWith('[')) return null;
    const response: Response = await safeFetch(url, {
      timeoutMs: FETCH_TIMEOUT_MS,
      headers: { Accept: 'text/html,application/xhtml+xml', 'User-Agent': 'AtelierApproach/1.0' }
    });
    const location = response.headers.get('location');
    if (response.status >= 300 && response.status < 400 && location) {
      const next = safeHttpUrl(location, url);
      url = next && host(next) === host(url) ? next : null;
      continue;
    }
    return response.ok ? { url, html: await readLimitedText(response) } : null;
  }
  return null;
}

/** The photo the site itself offers for sharing; sites announce it in more than one way. */
function publishedPicture(html: string) {
  const tags = html.match(/<(meta|link)\b[^<>]*>/gi) ?? [];
  const attribute = (tag: string, name: string) => new RegExp(`\\b${name}\\s*=\\s*["']([^"']+)["']`, 'i').exec(tag)?.[1];
  for (const wanted of ['og:image', 'og:image:secure_url', 'twitter:image', 'twitter:image:src', 'image', 'image_src']) {
    for (const tag of tags) {
      const key = attribute(tag, 'property') ?? attribute(tag, 'name') ?? attribute(tag, 'itemprop') ?? attribute(tag, 'rel');
      const value = attribute(tag, 'content') ?? attribute(tag, 'href');
      if (key?.toLowerCase() === wanted && value) return value;
    }
  }
  // Structured data for search engines: "image": "https://…".
  return /"image"\s*:\s*(?:\[\s*)?"(https?:[^"]+)"/i.exec(html)?.[1]?.replace(/\\\//g, '/') ?? null;
}

export function extractSiteContacts({ url, html }: Page): SiteContacts {
  const whatsapps = new Map<string, string>();
  let instagram: string | null = null;
  const places: SiteContacts['places'] = [];
  let pendingMap: string | null = null;
  // The text of a link ends where it closes or where the next one opens.
  for (const match of html.matchAll(/<a\b([^<>]*)>([^<]*(?:<(?!\/?a\b)[^<]*)*)/gi)) {
    const raw = /href\s*=\s*["']([^"']+)["']/i.exec(match[1])?.[1];
    const href = raw ? safeHttpUrl(decode(raw), url) : null;
    if (!href) continue;
    const whatsapp = toWhatsAppHref(href);
    if (MAP_LINK.test(href)) {
      pendingMap = href;
    } else if (whatsapp) {
      if (pendingMap) places.push({ map: pendingMap, whatsapp });
      pendingMap = null;
      const label = decode(match[2].replace(/<[^<>]*>/g, ' ')).replace(/\s+/g, ' ').trim().slice(0, 60);
      if (!whatsapps.get(whatsapp)) whatsapps.set(whatsapp, label);
    } else if (!instagram && /^https?:\/\/(www\.)?instagram\.com\/(?!p\/|reel\/|explore\/)[\w.]+\/?(\?|$)/i.test(href)) {
      instagram = href;
    }
  }
  const picture = publishedPicture(html);
  const image = picture ? safeHttpUrl(decode(picture), url) : null;
  const shared = (html.match(/<meta\b[^<>]*>/gi) ?? []).find((tag) => /property=["']og:(?:site_name|title)["']/i.test(tag) && /content=["'][^"']/i.test(tag));
  const title = (shared && /content=["']([^"']+)/i.exec(shared)?.[1])
    ?? /<title\b[^<>]*>([^<]+)/i.exec(html)?.[1] ?? '';
  return { url, title: decode(title).trim(), instagram, whatsapps: [...whatsapps].map(([href, label]) => ({ href, label })), places, image };
}

// Coordinates of a map link. Short links are only asked where they point; Google's page is never downloaded.
async function locate(map: string) {
  let target = map;
  if (/goo\.gl/i.test(new URL(map).hostname)) {
    const response = await safeFetch(map, { timeoutMs: FETCH_TIMEOUT_MS });
    target = response.headers.get('location') ?? '';
  }
  const point = /!3d(-?\d+\.\d+)!4d(-?\d+\.\d+)/.exec(target) ?? /@(-?\d+\.\d+),(-?\d+\.\d+)/.exec(target);
  if (!point) return null;
  const place = /\/maps\/place\/([^/@]+)/.exec(target)?.[1] ?? '';
  return { latitude: Number(point[1]), longitude: Number(point[2]), place: plain(decodeURIComponent(place.replace(/\+/g, ' '))) };
}

async function readSite(website: string): Promise<SiteContacts | null> {
  const home = await fetchPage(website);
  if (!home) return null;
  const contacts = extractSiteContacts(home);
  // Chains list each address on its own page.
  const link = [...home.html.matchAll(/href\s*=\s*["']([^"']+)["']/gi)]
    .filter((match) => /unidade|nossas-lojas|onde-estamos|enderecos/i.test(match[1]))
    .map((match) => safeHttpUrl(decode(match[1]), home.url))
    .find((url) => url && host(url) === host(home.url));
  const page = link ? await fetchPage(link).catch(() => null) : null;
  const places = (page ? extractSiteContacts(page) : contacts).places.slice(0, MAX_MAP_LINKS);
  const located = await Promise.all(places.map(async (item) => {
    const point = await locate(item.map).catch(() => null);
    return point ? { ...point, whatsapp: item.whatsapp } : null;
  }));
  let units = located.filter((unit): unit is NonNullable<typeof unit> => unit !== null);
  // A number the site labels with a unit's name must agree with the pairing, or the page was read wrong.
  const wrong = contacts.whatsapps.some(({ label, href }) => plain(label).length >= 4
    && units.some((unit) => unit.place.includes(plain(label)) && unit.whatsapp !== href));
  if (wrong) units = [];
  return { ...contacts, locations: places.length, units, unitsUrl: page?.url ?? home.url };
}

function metersBetween(a: { latitude: number; longitude: number }, b: { latitude: number; longitude: number }) {
  const rad = Math.PI / 180;
  const x = (b.longitude - a.longitude) * rad * Math.cos(((a.latitude + b.latitude) / 2) * rad);
  const y = (b.latitude - a.latitude) * rad;
  return Math.hypot(x, y) * 6_371_000;
}

// "Donana Restaurante" and "Donana - Mercado" carry the same brand; "Sorveteria Donana" does not.
const brandOf = (name: string) => plain(name.split(' - ')[0]).split(' ').filter((word) => !['restaurante', 'bar', 'lanchonete', 'loja', 'empresa'].includes(word)).join(' ');

function namesCompany(business: ExternalBusiness, contacts: SiteContacts) {
  const words = plain(business.name).split(' ').filter((word) => word.length > 3 && !['restaurante', 'lanchonete', 'loja', 'empresa'].includes(word));
  const title = plain(contacts.title);
  return words.some((word) => title.includes(word));
}

/** For a site with a single address: what it publishes belongs to the company that lists it. */
export function applySiteContacts(business: ExternalBusiness, contacts: SiteContacts): ExternalBusiness {
  // A chain's contacts are only attributed to a unit confirmed by its location.
  if ((contacts.locations ?? 0) > 1 || !namesCompany(business, contacts)) return business;
  const here = ` ${plain(`${business.name} ${business.address ?? ''}`)} `;
  const own = contacts.whatsapps.filter(({ label }) => plain(label).length >= 4 && here.includes(` ${plain(label)} `));
  const whatsapp = business.whatsapp ?? (own.length === 1 ? own[0].href : null);
  return {
    ...business,
    instagram: business.instagram ?? contacts.instagram,
    whatsapp,
    ...(whatsapp && !business.whatsapp ? { whatsappSourceUrl: contacts.url } : {}),
    ...(!whatsapp && contacts.whatsapps.length ? { siteWhatsapps: contacts.whatsapps.slice(0, 6) } : {})
  };
}

/** Adds what each official site confirms. What it cannot confirm stays empty. */
export async function addSiteContacts(businesses: ExternalBusiness[], timeoutMs: number) {
  const sites = new Map<string, Promise<SiteContacts | null>>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<null>((resolve) => { timer = setTimeout(() => resolve(null), timeoutMs); });
  const chains = new Map<string, { website: string; contacts: SiteContacts }>();
  const result = await Promise.all(businesses.map(async (business) => {
    const website = business.website ? safeHttpUrl(business.website) : null;
    if (!website || SOCIAL_HOSTS.test(new URL(website).hostname)) return business;
    const key = host(website);
    if (!sites.has(key)) sites.set(key, readSite(website).catch(() => null));
    const contacts = await Promise.race([sites.get(key)!, deadline]);
    if (!contacts || !namesCompany(business, contacts)) return business;
    if (contacts.units?.length) chains.set(key, { website: business.website!, contacts });
    const applied = applySiteContacts(business, contacts);
    return contacts.image && !applied.imageUrl ? { ...applied, imageUrl: contacts.image } : applied;
  }));
  clearTimeout(timer);

  // Each unit on a site goes to the single closest record of the same brand.
  const unlisted = new Set<ExternalBusiness>();
  for (const [key, { website, contacts }] of chains) {
    const confirmed = new Set<number>();
    for (const unit of contacts.units!) {
      let best: { index: number; meters: number } | null = null;
      result.forEach((business, index) => {
        if (typeof business.latitude !== 'number' || typeof business.longitude !== 'number') return;
        if (!brandOf(business.name) || !namesCompany(business, contacts)) return;
        if (brandOf(business.name).split(' ').some((word) => !plain(contacts.title).includes(word))) return;
        if (business.website && host(safeHttpUrl(business.website) ?? website) !== host(website)) return;
        const meters = metersBetween(unit, { latitude: business.latitude, longitude: business.longitude });
        if (meters <= SAME_UNIT_METERS && (!best || meters < best.meters)) best = { index, meters };
      });
      if (!best) continue;
      const { index } = best as { index: number };
      confirmed.add(index);
      const { siteWhatsapps: _choices, ...business } = result[index];
      result[index] = {
        ...business,
        website: business.website ?? website,
        instagram: business.instagram ?? contacts.instagram,
        whatsapp: unit.whatsapp,
        whatsappSourceUrl: contacts.unitsUrl
      };
    }
    // With the whole list of addresses located, a record pointing to this site from anywhere else is
    // an old or wrong listing. An incomplete list removes nothing.
    if (contacts.units!.length < 2 || contacts.units!.length !== contacts.locations || !confirmed.size) continue;
    result.forEach((business, index) => {
      const own = business.website ? safeHttpUrl(business.website) : null;
      if (confirmed.has(index)) return;
      const leftover = !business.website && typeof business.latitude === 'number' && typeof business.longitude === 'number'
        && brandOf(business.name) !== '' && namesCompany(business, contacts)
        && brandOf(business.name).split(' ').every((word) => plain(contacts.title).includes(word))
        && contacts.units!.some((unit) => metersBetween(unit, { latitude: business.latitude!, longitude: business.longitude! }) <= LEFTOVER_METERS);
      if (leftover || (own && host(own) === key)) unlisted.add(business);
    });
  }
  return result.filter((business) => !unlisted.has(business));
}
