import type { ExternalBusiness } from './osm';
import { phoneToWhatsAppHref, toWhatsAppHref } from './contact-links';

export type BusinessScore = {
  score: number;
  reasons: string[];
};

// National chains buy centrally, so they are listed after the businesses that can be approached.
const BIG_CHAINS = /\b(mc ?donald['’]?s?|burger king|bob['’]?s|taco bell|milky moo|chiquinho sorvetes|oggi sorvetes|rei do mate|casa do p[aã]o de queijo|cacau show|boticario|drogasil|droga raia|pague menos|smart ?fit|carrefour|subway|habib'?s|giraffas|spoleto|outback|pizza hut|domino'?s|china in box|coco bambu|starbucks|kfc|popeyes|madero)\b/i;

export function isBigChain(name: string) {
  return BIG_CHAINS.test(name);
}

/** Who can be approached comes first: not a big chain, then a WhatsApp or mobile number, then Instagram. */
export function compareProspects(first: ExternalBusiness, second: ExternalBusiness) {
  const reach = (business: ExternalBusiness) => Number(!isBigChain(business.name)) * 4
    + Number(Boolean(toWhatsAppHref(business.whatsapp) ?? phoneToWhatsAppHref(business.phone))) * 2
    + Number(Boolean(business.instagram));
  return reach(second) - reach(first);
}

export function approachabilityRank(business: ExternalBusiness) {
  const whatsappAction = toWhatsAppHref(business.whatsapp)
    ?? phoneToWhatsAppHref(business.phone);
  if (whatsappAction && business.instagram) return 0;
  if (whatsappAction) return 1;
  if (business.instagram || business.website) return 2;
  if (business.phone) return 3;
  return 4;
}

/**
 * How trustworthy and actionable a company's published data is (higher is better).
 * Explicit WhatsApp/Instagram/site published by the company count more than a guessed
 * WhatsApp link built from a mobile phone number.
 */
export function dataQualityScore(business: ExternalBusiness) {
  let points = 0;
  if (toWhatsAppHref(business.whatsapp)) points += 4;
  if (business.instagram) points += 3;
  if (business.website) points += 3;
  if (business.phone) points += 2;
  if (!business.whatsapp && phoneToWhatsAppHref(business.phone)) points += 1;
  if (business.address) points += 1;
  if (business.imageUrl) points += 1;
  return points;
}

export function scoreBusiness(business: ExternalBusiness): BusinessScore {
  const reasons: string[] = [];

  if (!business.phone) {
    reasons.push('Sem telefone cadastrado');
  }

  if (!business.website && !business.instagram) {
    reasons.push('Sem presença digital cadastrada');
  } else if (!business.website) {
    reasons.push('Sem site cadastrado');
  } else if (!business.instagram) {
    reasons.push('Sem Instagram cadastrado');
  }

  const missingDigital = Number(!business.website) * 20 + Number(!business.instagram) * 15;

  return {
    score: 15 + Number(!business.phone) * 20 + missingDigital,
    reasons
  };
}
