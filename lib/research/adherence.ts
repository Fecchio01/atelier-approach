import { nicheRule } from '@/lib/fsq-places';
import { analyzeProspect } from '@/lib/research/autonomous';

export const MIN_ADHERENCE = 80;

const plain = (value: string | null | undefined) => (value ?? '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase();
const BEACH_NICHE = /\b(barracas?|quiosques?|cabanas?|beach club)\b|\bde praia\b/;
const NOT_A_BEACH_PLACE = /\b(dessert|ice cream|sorveteria|acai|fast food|taco)\b/;

// Kinds of place that share words with a business without being one, unless the niche is of that kind.
const OTHER_KINDS: Array<[category: RegExp, niche: RegExp]> = [
  [/\b(restaurant|restaurante|bar|pub|cafe|cafeteria|bakery|padaria|pizzeria|pizzaria|snack|lanchonete|ice cream|sorveteria|dessert|fast food)\b/,
    /restaurante|\bbar|comida|aliment|cafe|doce|bolo|buffet|lanche|pizz|sorvet|acai|cerveja|marmita|padaria/],
  [/\b(hotel|hostel|motel|inn|bed and breakfast|hospedagem|pousada)\b/, /hotel|pousada|hosped|motel/],
  [/\b(school|college|university|escola|faculdade|universidade)\b/, /escola|curso|aula|faculdade|colegio|creche|ensino/],
  [/\b(church|temple|mosque|synagogue|igreja)\b/, /igreja|religi/],
  [/\b(hospital|pharmacy|drugstore|farmacia)\b/, /hospital|farmac|medic|clinic|saude/],
  [/\b(park|plaza|square|monument|cemetery|bus (station|stop)|train station|metro station|road|street|neighborhood|courthouse|city hall|government|residential|apartment)\b/,
    /parque|cemiterio|funerar|condominio|imove|apartamento/]
];

/**
 * Foursquare and Google are searched by category, so the word match made for Overture records
 * scored good results as unrelated. This reads the same record the way the search picked it.
 */
export function analyzeCandidate(input: Parameters<typeof analyzeProspect>[0] & { source?: string | null }) {
  const analysis = analyzeProspect(input);
  if (input.source !== 'Foursquare' && input.source !== 'Google Maps (Apify)') return analysis;
  if (!nicheRule(input.niche)) {
    // A niche searched by its words is confirmed by the company name.
    const category = plain(input.category);
    const confirmed = analysis.matchBasis === 'NAME' && input.status !== 'REVIEW_IDENTITY'
      && !OTHER_KINDS.some(([kind, niche]) => kind.test(category) && !niche.test(plain(input.niche)));
    return confirmed ? { ...analysis, fitScore: Math.max(analysis.fitScore, 82), recommendation: 'Boa correspondência para revisar' } : analysis;
  }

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
