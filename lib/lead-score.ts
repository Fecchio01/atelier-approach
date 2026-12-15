import type { ExternalBusiness } from './osm';
import { phoneToWhatsAppHref, toWhatsAppHref } from './contact-links';

export type BusinessScore = {
  score: number;
  reasons: string[];
};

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
