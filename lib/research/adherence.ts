import { nicheRule } from '@/lib/fsq-places';
import { analyzeProspect } from '@/lib/research/autonomous';

export const MIN_ADHERENCE = 80;

const plain = (value: string | null | undefined) => (value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const BEACH_NICHE = /\b(barracas?|quiosques?|cabanas?|beach club)\b|\bde praia\b/;
const NOT_A_BEACH_PLACE = /\b(dessert|ice cream|sorveteria|acai|fast food|taco)\b/;

/**
 * Foursquare and Google are searched by category, so the word match made for Overture records
 * scored good results as unrelated. This reads the same record the way the search picked it.
 */
export function analyzeCandidate(input: Parameters<typeof analyzeProspect>[0] & { source?: string | null }) {
  const analysis = analyzeProspect(input);
  if ((input.source !== 'Foursquare' && input.source !== 'Google Maps (Apify)') || !nicheRule(input.niche)) return analysis;

  let found = 0;
  if (BEACH_NICHE.test(plain(input.niche))) {
    const category = plain(input.category);
    const address = plain(input.address);
    if (/beach bar/.test(category) || /\b(barraca|quiosque|cabana|beach)/.test(plain(input.name))) found = 96;
    else if (!NOT_A_BEACH_PLACE.test(category) && !/shopping/.test(address) && /\b(praia|orla|avenida oceanica|avenida atlantica)\b/.test(address)) found = 84;
  } else if (input.source === 'Foursquare') {
    // The Foursquare niche query only returns records of the niche's own categories.
    found = 92;
  }
  const score = Math.max(found, BEACH_NICHE.test(plain(input.niche)) ? 0 : analysis.fitScore);
  const fitScore = input.status === 'REVIEW_IDENTITY' ? Math.min(score, 45) : score;
  if (!found) return { ...analysis, fitScore };
  return {
    ...analysis,
    fitScore,
    ...(input.status === 'REVIEW_IDENTITY' ? {} : {
      summary: `Encontrada pela categoria ou localização publicada para ${input.niche}.`,
      recommendation: 'Boa correspondência para revisar'
    })
  };
}
