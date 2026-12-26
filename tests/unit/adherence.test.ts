import { describe, expect, it } from 'vitest';

import { analyzeCandidate } from '@/lib/research/adherence';

const fit = (niche: string, name: string, category: string, address = 'Rua 1', source = 'Foursquare') => analyzeCandidate({
  niche, name, category, address, source, phone: null, website: null, instagram: null, whatsapp: null, latitude: null, longitude: null, status: 'NEW'
}).fitScore;

describe('adherence of records found by category', () => {
  it('scores what the niche search picked as a match and leaves mall counters out', () => {
    expect(fit('restaurante', 'Cantina da Ana', 'Mediterranean Restaurant')).toBeGreaterThanOrEqual(80);
    expect(fit('barracas de praia', 'QuiQui', 'Beach Bar')).toBeGreaterThanOrEqual(80);
    expect(fit('barracas de praia', 'Barraca do Loro', 'Restaurante')).toBeGreaterThanOrEqual(80);
    expect(fit('barracas de praia', 'Pesqueiro', 'Restaurante', 'Avenida Atlântica, 10')).toBeGreaterThanOrEqual(80);
    expect(fit('barracas de praia', 'Havanna', 'Dessert Shop', 'Botafogo Praia Shopping')).toBeLessThan(80);
    expect(fit('barracas de praia', 'Pesqueiro', 'Restaurante', 'Av. Lúcio Costa', 'Google Maps (Apify)')).toBeLessThan(80);
  });
});
