import { describe, expect, test } from 'vitest';

import { fillList, splitForApproach, whySuggested } from '../../lib/research/daily-list';

const company = (name: string, over: Record<string, unknown> = {}) => ({
  name, phone: null as string | null, whatsapp: null as string | null, instagram: null as string | null, website: null as string | null,
  status: 'NEW' as const, leadId: null as string | null, commercialAnalysis: null, ...over
});

describe('order of the list of the day', () => {
  test('puts what can be approached first and phone with address only at the end', () => {
    const { ready, onlyPhone, inFunnel } = splitForApproach([
      company('Só fixo', { phone: '(19) 3333-4444' }),
      company('Site', { website: 'https://example.com' }),
      company('Celular sem rede', { phone: '(19) 99999-8888' }),
      company('Instagram', { instagram: 'https://instagram.com/x' }),
      company('WhatsApp', { whatsapp: 'https://wa.me/5519999990000' }),
      company('No funil', { whatsapp: 'https://wa.me/5519999990001', leadId: 'lead' })
    ]);
    expect(ready.map(({ name }) => name)).toEqual(['WhatsApp', 'Instagram', 'Site']);
    expect(onlyPhone.map(({ name }) => name)).toEqual(['Celular sem rede', 'Só fixo']);
    expect(inFunnel.map(({ name }) => name)).toEqual(['No funil']);
  });

  test('a doubtful identity waits after the companies that are sure', () => {
    const { ready } = splitForApproach([
      company('Duvidosa', { whatsapp: 'https://wa.me/5519999990000', status: 'REVIEW_IDENTITY' }),
      company('Certa', { instagram: 'https://instagram.com/x' })
    ]);
    expect(ready.map(({ name }) => name)).toEqual(['Certa', 'Duvidosa']);
  });
});

describe('why a company is suggested', () => {
  const analysed = (matchBasis: string) => ({ commercialAnalysis: { matchBasis } });

  test('says where the niche shows and the best way to reach it', () => {
    expect(whySuggested(company('A', { ...analysed('NAME_AND_CATEGORY'), whatsapp: 'https://wa.me/5519999990000' }), 'barbearia'))
      .toBe('É barbearia pelo nome e pela categoria. Tem WhatsApp publicado.');
    expect(whySuggested(company('B', { ...analysed('CATEGORY'), instagram: 'https://instagram.com/x' }), 'academia'))
      .toBe('É academia pela categoria. Tem Instagram.');
    expect(whySuggested(company('C', { ...analysed('NAME'), phone: '(19) 99999-8888' }), 'pet shop'))
      .toBe('Tem pet shop no nome. Só telefone: celular, dá para tentar o WhatsApp.');
    expect(whySuggested(company('D', { phone: '(19) 3333-4444' }), 'pet shop'))
      .toBe('Apareceu na busca de pet shop. Só telefone fixo: ligue.');
    expect(whySuggested(company('E'), 'pet shop')).toBe('Apareceu na busca de pet shop. Sem contato publicado.');
  });
});

test('discarded companies take no place in the list of the day', () => {
  const item = (name: string, discardedAt: string | null = null) => ({ name, candidate: { discardedAt, status: 'NEW' } });
  expect(fillList([item('A', 'ontem'), item('B'), item('C'), item('D')], 2).map(({ name }) => name)).toEqual(['B', 'C', 'A']);
});
