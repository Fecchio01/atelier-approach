import { toWhatsAppHref } from './contact-links';
import type { ExternalBusiness } from './osm';
import { readLimitedText, safeHttpUrl } from './prospect-enrichment';

const FETCH_TIMEOUT_MS = 4_000;
const MAX_REDIRECTS = 3;
const SOCIAL_HOSTS = /(^|\.)(instagram\.com|facebook\.com|linkedin\.com|linktr\.ee|wa\.me|whatsapp\.com)$/;

type Page = { url: string; html: string };
export type SiteContacts = { url: string; title: string; instagram: string | null; whatsapps: Array<{ label: string; href: string }> };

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
    const response: Response = await fetch(url, {
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS), redirect: 'manual',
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

export function extractSiteContacts({ url, html }: Page): SiteContacts {
  const whatsapps = new Map<string, string>();
  let instagram: string | null = null;
  // The text of a link ends where it closes or where the next one opens.
  for (const match of html.matchAll(/<a\b([^>]*)>([^<]*(?:<(?!\/?a\b)[^<]*)*)/gi)) {
    const raw = /href\s*=\s*["']([^"']+)["']/i.exec(match[1])?.[1];
    const href = raw ? safeHttpUrl(decode(raw), url) : null;
    if (!href) continue;
    const whatsapp = toWhatsAppHref(href);
    if (whatsapp) {
      const label = decode(match[2].replace(/<[^>]*>/g, ' ')).replace(/\s+/g, ' ').trim().slice(0, 60);
      if (!whatsapps.get(whatsapp)) whatsapps.set(whatsapp, label);
    } else if (!instagram && /^https?:\/\/(www\.)?instagram\.com\/(?!p\/|reel\/|explore\/)[\w.]+\/?(\?|$)/i.test(href)) {
      instagram = href;
    }
  }
  const title = /property=["']og:(?:site_name|title)["'][^>]*content=["']([^"']+)/i.exec(html)?.[1]
    ?? /<title[^>]*>([^<]+)/i.exec(html)?.[1] ?? '';
  return { url, title: decode(title).trim(), instagram, whatsapps: [...whatsapps].map(([href, label]) => ({ href, label })) };
}

// "Donana Restaurante" and "Donana - Mercado" carry the same brand; "Sorveteria Donana" does not.
const brandOf = (name: string) => plain(name.split(' - ')[0]).split(' ').filter((word) => !['restaurante', 'bar', 'lanchonete', 'loja', 'empresa'].includes(word)).join(' ');

export function applySiteContacts(business: ExternalBusiness, contacts: SiteContacts): ExternalBusiness {
  // The page must name the company before anything on it is attributed to it.
  const words = plain(business.name).split(' ').filter((word) => word.length > 3 && !['restaurante', 'lanchonete', 'loja', 'empresa'].includes(word));
  const title = plain(contacts.title);
  if (!words.length || !words.some((word) => title.includes(word))) return business;

  // A chain site labels each number with its unit; only a label found in this unit's name or address is its own.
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

/** Adds what each official site publishes. A slow or broken site leaves its companies as they were. */
export async function addSiteContacts(businesses: ExternalBusiness[], timeoutMs: number) {
  const sites = new Map<string, Promise<SiteContacts | null>>();
  let timer: ReturnType<typeof setTimeout> | undefined;
  const deadline = new Promise<null>((resolve) => { timer = setTimeout(() => resolve(null), timeoutMs); });
  // Sites that named their company, by brand, for the other units listed without one.
  const brands = new Map<string, Map<string, { website: string; contacts: SiteContacts }>>();
  const enriched = await Promise.all(businesses.map(async (business) => {
    const website = business.website ? safeHttpUrl(business.website) : null;
    if (!website || SOCIAL_HOSTS.test(new URL(website).hostname)) return business;
    if (!sites.has(website)) {
      sites.set(website, fetchPage(website).then((page) => page ? extractSiteContacts(page) : null).catch(() => null));
    }
    const contacts = await Promise.race([sites.get(website)!, deadline]);
    if (!contacts) return business;
    const applied = applySiteContacts(business, contacts);
    if (applied !== business) {
      const brand = brandOf(business.name);
      brands.set(brand, (brands.get(brand) ?? new Map()).set(host(contacts.url), { website: business.website!, contacts }));
    }
    return applied;
  }));
  clearTimeout(timer);
  return enriched.map((business) => {
    const sites = business.website ? undefined : brands.get(brandOf(business.name));
    // Two different sites under one name means two different companies: borrow neither.
    if (sites?.size !== 1) return business;
    const [{ website, contacts }] = [...sites.values()];
    const applied = applySiteContacts({ ...business, website }, contacts);
    return { ...applied, sharedSite: true };
  });
}
