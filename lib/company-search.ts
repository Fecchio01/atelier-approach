import { toWhatsAppHref } from './contact-links';
import { normalizeWords } from './crm-search';

type SearchableCompany = { name: string | null; phone: string | null; whatsapp: string | null };

/** The number as dialled inside Brazil, whatever way it was written. */
function nationalDigits(value: string) {
  const digits = value.replace(/\D/g, '').replace(/^0+/, '');
  const hasCountry = digits.startsWith('55') && (digits.length >= 12 || value.trim().startsWith('+'));
  return hasCountry ? digits.slice(2) : digits;
}

function phoneNumbers(company: SearchableCompany) {
  // A WhatsApp link may carry a ready-made message: only its number counts.
  const link = toWhatsAppHref(company.whatsapp)?.split('?')[0];
  return [company.phone, link].filter((value): value is string => Boolean(value)).map(nationalDigits);
}

/** Companies whose name has every typed word, or whose number has the typed digits. Best names first. */
export function matchCompanies<T extends SearchableCompany>(companies: T[], query: string, limit = 8): T[] {
  const text = normalizeWords(query);
  if (text.length < 2) return [];
  const words = text.split(' ');
  const digits = /^[\d\s()+.-]+$/.test(query.trim()) ? nationalDigits(query) : '';

  return companies.flatMap((company) => {
    const name = normalizeWords(company.name ?? '');
    const rank = name.startsWith(text) ? 0
      : words.every((word) => ` ${name}`.includes(` ${word}`)) ? 1
        : words.every((word) => name.includes(word)) ? 2
          : digits.length >= 3 && phoneNumbers(company).some((number) => number.includes(digits)) ? 3
            : null;
    return rank === null ? [] : [{ company, rank, name }];
  })
    .sort((a, b) => a.rank - b.rank || a.name.localeCompare(b.name, 'pt-BR'))
    .slice(0, limit)
    .map(({ company }) => company);
}
