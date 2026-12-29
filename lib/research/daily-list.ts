import { phoneToWhatsAppHref, toWhatsAppHref } from '../contact-links';

/*
 * The list of the day as a person reads it: who to approach first and why.
 * Runs in the browser, so nothing here may reach the server.
 */
type Listed = {
  phone: string | null;
  whatsapp: string | null;
  instagram: string | null;
  website: string | null;
  status: string;
  leadId: string | null;
  commercialAnalysis: { matchBasis?: string } | null;
};

function reach(company: Listed) {
  if (toWhatsAppHref(company.whatsapp)) return 0;
  if (company.instagram) return phoneToWhatsAppHref(company.phone) ? 1 : 2;
  if (company.website) return 3;
  if (phoneToWhatsAppHref(company.phone)) return 4;
  return company.phone ? 5 : 6;
}

const order = (first: Listed, second: Listed) =>
  Number(first.status === 'REVIEW_IDENTITY') - Number(second.status === 'REVIEW_IDENTITY') || reach(first) - reach(second);

/** A company with nothing beyond phone and address goes to the end (decision of 29/12/2026). */
export function splitForApproach<T extends Listed>(companies: T[]) {
  const open = companies.filter(({ leadId }) => !leadId).sort(order);
  return {
    ready: open.filter((company) => reach(company) < 4),
    onlyPhone: open.filter((company) => reach(company) >= 4),
    inFunnel: companies.filter(({ leadId }) => leadId)
  };
}

export function whySuggested(company: Listed, niche: string) {
  const basis = company.commercialAnalysis?.matchBasis;
  const fit = basis === 'NAME_AND_CATEGORY' ? `É ${niche} pelo nome e pela categoria.`
    : basis === 'CATEGORY' ? `É ${niche} pela categoria.`
      : basis === 'NAME' ? `Tem ${niche} no nome.`
        : `Apareceu na busca de ${niche}.`;
  const way = reach(company);
  const contact = way === 0 ? 'Tem WhatsApp publicado.'
    : way <= 2 ? 'Tem Instagram.'
      : way === 3 ? 'Tem site.'
        : way === 4 ? 'Só telefone: celular, dá para tentar o WhatsApp.'
          : way === 5 ? 'Só telefone fixo: ligue.'
            : 'Sem contato publicado.';
  return `${fit} ${contact}`;
}

/** A list holds up to `limit` companies; the discarded ones stay aside and take no place in it. */
export function fillList<T extends { candidate: { discardedAt?: Date | string | null; status: string } }>(items: T[], limit: number) {
  const out = ({ candidate }: T) => Boolean(candidate.discardedAt) || candidate.status === 'REJECTED';
  return [...items.filter((item) => !out(item)).slice(0, limit), ...items.filter(out)];
}
