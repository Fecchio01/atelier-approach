// Pure rules of the ready messages, shared by the server and the browser.
import { getBusinessNicheLabel } from '@/lib/business-category';

export const messageFields = [
  { key: 'empresa', label: 'Nome da empresa' },
  { key: 'nicho', label: 'Nicho' },
  { key: 'cidade', label: 'Cidade' },
  { key: 'seu nome', label: 'Seu nome' },
  { key: 'sua empresa', label: 'Sua empresa' }
] as const;

export type MessageField = typeof messageFields[number]['key'];
export type MessageValues = Partial<Record<MessageField, string | null>>;

// Only the exact names above are fields; any other braces are the person's own text.
const fieldPattern = new RegExp(`\\{(${messageFields.map(({ key }) => key).join('|')})\\}`, 'g');

/** Fills the fields. A missing value leaves with the words that only served it. */
export function fillMessage(text: string, values: MessageValues) {
  return text.split('\n').reduce<{ lines: string[]; dropped: boolean }>(({ lines, dropped }, source) => {
    const line = fillLine(source, values);
    if (line === null) return { lines, dropped: true };
    // A removed line must not leave two blank lines where there was one.
    if (dropped && !line.trim() && !lines.at(-1)?.trim()) return { lines, dropped };
    return { lines: [...lines, line], dropped: false };
  }, { lines: [], dropped: false }).lines.join('\n').replace(/\n+$/, (end) => (text.endsWith('\n') ? end : ''));
}

// Words that only introduce the field after them.
const leadIn = /(?:^|(?<![\p{L}\p{N}]))(?:aqui é|aqui quem fala é|meu nome é|sou|falo|na cidade de|da cidade de|cidade de|na região de|região de|no ramo de|ramo de|na área de|área de|no segmento de|segmento de|perto de|da empresa|a empresa|sobre|de|da|do|das|dos|em|na|no|nas|nos|com|para|pra|pela|pelo|pelas|pelos|a|o|as|os)$/iu;
const introduces = /(?<![\p{L}\p{N}])(?:aqui é|aqui quem fala é|meu nome é|sou|falo)(?: o| a)?$/iu;
const sentenceEnd = /(?:^|[.!?…])$/u;
const punctuation = /^[,;:.!?…)\]]/u;

function fillLine(source: string, values: MessageValues): string | null {
  let done = '';
  let rest = source;
  let removed = false;
  for (;;) {
    fieldPattern.lastIndex = 0;
    const match = fieldPattern.exec(rest);
    if (!match) break;
    let before = rest.slice(0, match.index);
    let after = rest.slice(match.index + match[0].length);
    const value = (values[match[1] as MessageField] ?? '').replace(/\s+/g, ' ').trim();
    if (value) {
      done += before + value;
      rest = after;
      continue;
    }
    removed = true;
    before = (done + before).trimEnd();
    done = '';
    // "Aqui é {seu nome}, da Aurora" keeps its opening: "Aqui é da Aurora".
    const next = /^,\s*(?=(?:da|do|de) )/i.exec(after);
    const nextField = next && new RegExp(`^(?:da|do|de) \\{(${messageFields.map(({ key }) => key).join('|')})\\}`, 'i').exec(after.slice(next[0].length));
    if (next && introduces.test(before) && (!nextField || values[nextField[1] as MessageField]?.trim())) {
      after = after.slice(next[0].length);
    } else {
      for (let times = 0; times < 3 && leadIn.test(before); times += 1) before = before.replace(leadIn, '').trimEnd();
    }
    after = after.trimStart();

    if (/[([]$/.test(before) && /^[)\]]/.test(after)) {
      before = before.slice(0, -1).trimEnd();
      after = after.slice(1).trimStart();
    }
    if (punctuation.test(after) || !after) before = before.replace(/\s*[,;:\-–—]+$/u, '');
    if (sentenceEnd.test(before)) {
      after = after.replace(/^(?:[,;:.!?…\-–—]+\s*|e(?![\p{L}\p{N}]))+/u, '').trimStart();
      after = after.charAt(0).toLocaleUpperCase('pt-BR') + after.slice(1);
    }
    const glue = before && after && !punctuation.test(after) && !/[([]$/.test(before) ? ' ' : '';
    done = before + glue;
    rest = after;
  }
  const line = done + rest;
  if (!removed) return line;
  // Nothing but punctuation is left of the line: it goes.
  return /[\p{L}\p{N}\p{Extended_Pictographic}]/u.test(line) ? line.trimEnd() : null;
}

const plain = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

const states = 'acre,alagoas,amapa,amazonas,bahia,ceara,distrito federal,espirito santo,goias,maranhao,mato grosso,mato grosso do sul,minas gerais,para,paraiba,parana,pernambuco,piaui,rio de janeiro,rio grande do norte,rio grande do sul,rondonia,roraima,santa catarina,sao paulo,sergipe,tocantins'.split(',');
const codes = 'AC,AL,AP,AM,BA,CE,DF,ES,GO,MA,MT,MS,MG,PA,PB,PR,PE,PI,RJ,RN,RS,RO,RR,SC,SP,SE,TO'.split(',');
// Also city names, so a single one at the end does not say which of the two it is.
const alsoCities = new Set(['rio de janeiro', 'sao paulo']);
const streetLike = /\d|^(?:rua|r\.|av\.?|avenida|travessa|estrada|rodovia|praça|alameda|loja|sala)\s|^centro$/i;

/** The city, only when the address says which part it is. A wrong city is worse than none. */
export function cityFromAddress(address: string | null | undefined, knownCities: string[] = []) {
  const parts = (address ?? '').split(',').map((part) => part.trim())
    .filter((part) => part && !/^\d{5}-?\d{3}$/.test(part) && !/^bra[sz]il$/i.test(part));
  const known = new Set(knownCities.map((city) => plain(city.split(/\s+-\s+|,|\//)[0])).filter(Boolean));
  const cityLike = (part: string | undefined) => part && !streetLike.test(part) ? part : '';

  for (let index = parts.length - 1; index >= 0; index -= 1) {
    const [, city, code] = /^(.+?)\s*[-/]\s*([A-Z]{2})$/.exec(parts[index]) ?? [];
    if (code && codes.includes(code)) return cityLike(city);
    if (known.has(plain(parts[index]))) return parts[index];
  }
  const last = parts.at(-1);
  if (!last) return '';
  if (codes.includes(last)) return cityLike(parts.at(-2));
  if (!states.includes(plain(last))) return '';
  if (!alsoCities.has(plain(last))) return cityLike(parts.at(-2));
  return plain(parts.at(-2) ?? '') === plain(last) ? last : '';
}

/** The niche as it reads inside a sentence; empty when the record only has a source's raw tag. */
export function nicheForMessage(category: string | null | undefined) {
  if (!category?.trim()) return '';
  const label = getBusinessNicheLabel(category);
  // A tag nobody translated, like "fast_food", would read as a mistake in the customer's hands.
  const untranslated = /[_=:]/.test(category) && label.toLowerCase() === category.trim().replace(/[_-]+/g, ' ').toLowerCase();
  if (label === 'Não identificado' || untranslated) return '';
  return label.toLocaleLowerCase('pt-BR');
}

function singular(word: string) {
  if (word.length < 4) return word;
  if (/(oes|aes)$/.test(word)) return `${word.slice(0, -3)}ao`;
  if (/(ais|eis|ois)$/.test(word)) return `${word.slice(0, -2)}l`;
  if (/(res|zes)$/.test(word)) return word.slice(0, -2);
  return word.replace(/s$/, '');
}

const nicheKey = (niche: string | null | undefined) => plain(nicheForMessage(niche) || (niche ?? '')).split(' ').map(singular).join(' ');

/** Ignores capitals, accents and simple plurals, and reads source categories as their label. */
export function sameNiche(one: string | null | undefined, other: string | null | undefined) {
  const key = nicheKey(one);
  return key !== '' && key === nicheKey(other);
}

/** What one company may be sent: the messages of its niche first, then the general ones. */
export function templatesForNiche<T extends { niche: string }>(templates: T[], category: string | null | undefined) {
  return [...templates.filter(({ niche }) => sameNiche(niche, category)), ...templates.filter(({ niche }) => !niche.trim())];
}
