/**
 * Turns a free-text niche ("instalação de ar-condicionado") into the words the place data
 * actually uses. Without this only the whole phrase matched, so most service niches found nothing.
 */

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
