/**
 * Turns a free-text niche ("instalação de ar-condicionado") into the words the place data
 * actually uses. Without this only the whole phrase matched, so most service niches found nothing.
 */

export const DEFAULT_OVERTURE_NICHE = 'estética automotiva';

export function normalizeSearchTerm(value: string) {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLowerCase().replace(/[-_\s]+/g, ' ').trim();
}

export const NICHE_TAXONOMY_TERMS: Record<string, string[]> = {
  barbearia: ['barber', 'barber shop', 'barbershop'],
  'salao de beleza': ['beauty salon', 'hair salon'],
  'clinica odontologica': ['dentist', 'dental', 'dental clinic'],
  dentista: ['dentist', 'dental'],
  academia: ['gym', 'fitness center'],
  pilates: ['pilates studio', 'pilates studios'],
  'estudio de pilates': ['pilates', 'pilates studio'],
  'estudios de pilates': ['pilates', 'pilates studio'],
  'studio de pilates': ['pilates', 'pilates studio'],
  'studios de pilates': ['pilates', 'pilates studio'],
  cafeteria: ['cafe', 'coffee shop', 'coffeehouse', 'coffee roaster'],
  cafe: ['cafe', 'coffee shop', 'coffeehouse', 'coffee roaster'],
  restaurante: ['restaurant'],
  imobiliaria: ['real estate agency', 'real estate'],
  'pet shop': ['pet shop', 'pet store', 'pet supply'],
  'loja de roupa': ['loja de roupas', 'roupa', 'roupas', 'vestuario', 'clothing store', 'clothing', 'apparel store', 'apparel', 'fashion store', 'fashion boutique', 'womens clothing', "women's clothing", 'mens clothing', "men's clothing", 'moda feminina', 'moda masculina', 'lingerie', 'loja de lingerie', 'lingerie store', 'lingerie shop', 'underwear store', 'intimate apparel', 'roupa intima'],
  'loja de roupas': ['loja de roupa', 'roupa', 'roupas', 'vestuario', 'clothing store', 'clothing', 'apparel store', 'apparel', 'fashion store', 'fashion boutique', 'womens clothing', "women's clothing", 'mens clothing', "men's clothing", 'moda feminina', 'moda masculina', 'lingerie', 'loja de lingerie', 'lingerie store', 'lingerie shop', 'underwear store', 'intimate apparel', 'roupa intima'],
  roupas: ['loja de roupa', 'loja de roupas', 'vestuario', 'clothing store', 'clothing', 'apparel store', 'apparel', 'fashion store', 'fashion boutique', 'womens clothing', "women's clothing", 'mens clothing', "men's clothing", 'moda feminina', 'moda masculina', 'lingerie', 'loja de lingerie', 'lingerie store', 'lingerie shop', 'underwear store', 'intimate apparel', 'roupa intima'],
  vestuario: ['loja de roupa', 'loja de roupas', 'roupas', 'clothing store', 'clothing', 'apparel store', 'apparel', 'fashion store', 'fashion boutique', 'womens clothing', "women's clothing", 'mens clothing', "men's clothing", 'moda feminina', 'moda masculina', 'lingerie', 'loja de lingerie', 'lingerie store', 'lingerie shop', 'underwear store', 'intimate apparel', 'roupa intima'],
  'clothing store': ['clothing', 'apparel store', 'apparel', 'loja de roupa', 'loja de roupas', 'roupas', 'vestuario', 'fashion store', 'fashion boutique', 'womens clothing', "women's clothing", 'mens clothing', "men's clothing", 'moda feminina', 'moda masculina', 'lingerie', 'loja de lingerie', 'lingerie store', 'lingerie shop', 'underwear store', 'intimate apparel', 'roupa intima'],
  clothing: ['clothing store', 'apparel store', 'apparel', 'loja de roupa', 'loja de roupas', 'roupas', 'vestuario', 'fashion store', 'fashion boutique', 'womens clothing', "women's clothing", 'mens clothing', "men's clothing", 'moda feminina', 'moda masculina', 'lingerie', 'loja de lingerie', 'lingerie store', 'lingerie shop', 'underwear store', 'intimate apparel', 'roupa intima'],
  'apparel store': ['clothing store', 'clothing', 'apparel', 'loja de roupa', 'loja de roupas', 'roupas', 'vestuario', 'fashion store', 'fashion boutique', 'womens clothing', "women's clothing", 'mens clothing', "men's clothing", 'moda feminina', 'moda masculina', 'lingerie', 'loja de lingerie', 'lingerie store', 'lingerie shop', 'underwear store', 'intimate apparel', 'roupa intima'],
  'fashion store': ['fashion boutique', 'apparel store', 'apparel', 'clothing store', 'clothing', 'loja de roupa', 'loja de roupas', 'moda feminina', 'moda masculina'],
  'fashion boutique': ['fashion store', 'apparel store', 'apparel', 'clothing store', 'clothing', 'loja de roupa', 'loja de roupas', 'moda feminina', 'moda masculina'],
  'moda feminina': ['loja de roupa', 'loja de roupas', 'roupas', 'vestuario', 'fashion store', 'fashion boutique', 'womens clothing', "women's clothing", 'lingerie', 'loja de lingerie', 'roupa intima'],
  'moda masculina': ['loja de roupa', 'loja de roupas', 'roupas', 'vestuario', 'fashion store', 'fashion boutique', 'mens clothing', "men's clothing"],
  'womens clothing': ['women’s clothing', 'fashion store', 'fashion boutique', 'apparel', 'clothing', 'loja de roupa', 'moda feminina'],
  "women's clothing": ['womens clothing', 'fashion store', 'fashion boutique', 'apparel', 'clothing', 'loja de roupa', 'moda feminina'],
  'mens clothing': ['men’s clothing', 'fashion store', 'fashion boutique', 'apparel', 'clothing', 'loja de roupa', 'moda masculina'],
  multimarcas: ['multimarcas', 'loja de roupa', 'loja de roupas', 'roupas', 'vestuario', 'clothing store', 'clothing', 'apparel store', 'fashion store', 'fashion boutique', 'moda feminina', 'moda masculina', 'lingerie'],
  'cesta basica': ['cestas basicas', 'cesta de alimentos', 'cestas de alimentos', 'kit de alimentos', 'food basket', 'basic food basket', 'grocery store', 'supermarket', 'food store', 'food market', 'mercado', 'supermercado', 'mercearia'],
  'cestas basicas': ['cesta basica', 'cesta de alimentos', 'cestas de alimentos', 'kit de alimentos', 'food basket', 'basic food basket', 'grocery store', 'supermarket', 'food store', 'food market', 'mercado', 'supermercado', 'mercearia'],
  "men's clothing": ['mens clothing', 'fashion store', 'fashion boutique', 'apparel', 'clothing', 'loja de roupa', 'moda masculina'],
  oficina: ['automotive repair', 'auto repair', 'mechanic'],
  'oficina mecanica': ['automotive repair', 'auto repair', 'mechanic'],
  'lava jato': ['car wash', 'auto wash'],
  'estetica automotiva': ['auto detailing', 'car detailing', 'auto repair', 'car wash']
};

export function isClothingNiche(niche: string) {
  return ['loja de roupa', 'loja de roupas', 'roupas', 'vestuario', 'clothing', 'clothing store', 'apparel', 'apparel store',
    'fashion store', 'fashion boutique', 'moda feminina', 'moda masculina', 'womens clothing', "women's clothing", 'mens clothing', "men's clothing", 'multimarcas']
    .includes(normalizeSearchTerm(niche));
}

export function isFoodBasketNiche(niche: string) {
  return ['cesta basica', 'cestas basicas'].includes(normalizeSearchTerm(niche));
}

export function isDefaultAutomotiveNiche(niche: string) {
  return normalizeSearchTerm(niche) === normalizeSearchTerm(DEFAULT_OVERTURE_NICHE);
}

function hasKnownNicheTaxonomy(niche: string) {
  return Object.hasOwn(NICHE_TAXONOMY_TERMS, normalizeSearchTerm(niche));
}

/** A niche without hand-written rules, matched through translated terms. */
export function isCustomNiche(niche: string) {
  return !isDefaultAutomotiveNiche(niche) && !isClothingNiche(niche) && !isFoodBasketNiche(niche) && !hasKnownNicheTaxonomy(niche);
}

// Words that describe the kind of business, not the subject: "instalação de ar-condicionado"
// is about "ar condicionado".
const LEADING_WORDS = /^(empresas?|lojas?|servicos?|instalacao|instalacoes|instaladora?|instaladores|manutencao|conserto|reparos?|vendas?|venda e instalacao|comercio|distribuidora|assistencia tecnica|oficina|escritorio|agencia|especialistas?|prestadora?|prestadores|tecnico)\s+((e|de|do|da|dos|das|para|em)\s+)*/;

const TOO_GENERIC = new Set(['empresa', 'empresas', 'loja', 'lojas', 'servico', 'servicos', 'comercio', 'instalacao', 'manutencao',
  'venda', 'vendas', 'centro', 'casa', 'grupo', 'store', 'shop', 'service', 'services', 'company', 'business', 'retail', 'professional services']);

// The place categories are in English; these cover common niches even without the AI.
const SUBJECT_TERMS: Array<[RegExp, string[]]> = [
  [/ar condicionado|climatizacao|refrigeracao/, ['ar condicionado', 'climatizacao', 'refrigeracao', 'hvac', 'air conditioning']],
  [/energia solar|fotovoltaic|placas? solar/, ['energia solar', 'solar', 'fotovoltaica', 'solar installation', 'solar energy']],
  [/encanador|hidraulic|desentup/, ['encanador', 'hidraulica', 'desentupidora', 'plumbing', 'plumber']],
  [/eletricista|instalacoes eletricas/, ['eletricista', 'electrician', 'electrical contractor']],
  [/marcen|moveis planejados/, ['marcenaria', 'moveis planejados', 'carpenter', 'cabinet maker']],
  [/vidracaria|vidraceiro/, ['vidracaria', 'vidros', 'glass and mirror', 'glazier']],
  [/serralheri|serralheiro/, ['serralheria', 'metal fabricator', 'welder']],
  [/dedetiz|controle de pragas/, ['dedetizadora', 'dedetizacao', 'pest control']],
  [/piscina/, ['piscina', 'piscinas', 'pool cleaning', 'pool and hot tub']],
  [/advoca|advogad/, ['advocacia', 'advogado', 'advogados', 'lawyer', 'legal services']],
  [/contabil|contador/, ['contabilidade', 'contador', 'contabil', 'accountant', 'accounting']],
  [/veterinari/, ['veterinaria', 'veterinario', 'veterinarian']],
  [/grafica/, ['grafica', 'printing services', 'print shop']]
];

function normalize(value: string) {
  return value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

export function cleanSearchTerms(terms: unknown): string[] {
  if (!Array.isArray(terms)) return [];
  const cleaned = terms.filter((term): term is string => typeof term === 'string').map(normalize)
    .filter((term) => term.length >= 3 && term.length <= 40 && !TOO_GENERIC.has(term));
  return [...new Set(cleaned)].slice(0, 14);
}

export function localNicheTerms(niche: string): string[] {
  const phrase = normalize(niche);
  let subject = phrase;
  while (LEADING_WORDS.test(subject)) subject = subject.replace(LEADING_WORDS, '');
  const variants = [phrase, subject];
  // Simple singular/plural: "piercing"/"piercings", "tatuador"/"tatuadores".
  if (/[^s]s$/.test(subject)) variants.push(subject.slice(0, -1));
  else variants.push(`${subject}s`);
  for (const [pattern, terms] of SUBJECT_TERMS) if (pattern.test(phrase)) variants.push(...terms);
  return cleanSearchTerms(variants);
}

export function readSearchTerms(criteria: unknown): string[] {
  if (!criteria || typeof criteria !== 'object' || Array.isArray(criteria)) return [];
  return cleanSearchTerms((criteria as { searchTerms?: unknown }).searchTerms);
}
