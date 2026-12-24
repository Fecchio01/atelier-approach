import { describe, expect, test } from 'vitest';

import { matchesOvertureSearch } from '../../lib/overture';
import { analyzeProspect } from '../../lib/research/autonomous';
import { cleanSearchTerms, localNicheTerms } from '../../lib/research/niche-terms';

const niche = 'instalação de ar-condicionado';
const empty = { address: null, phone: null, website: null, instagram: null, whatsapp: null, latitude: null, longitude: null, status: 'NEW' as const };

describe('niches made of several words', () => {
  test('reduces the phrase to its subject and adds the category words', () => {
    expect(localNicheTerms(niche)).toEqual(expect.arrayContaining(['ar condicionado', 'hvac']));
    expect(localNicheTerms('empresa de energia solar')).toContain('energia solar');
  });

  test('matches by category or name and keeps car services out', () => {
    expect(matchesOvertureSearch({ name: 'Frigelar', category: 'hvac_service' }, { niche })).toBe(true);
    expect(matchesOvertureSearch({ name: 'K2 Ar-Condicionado', category: null }, { niche })).toBe(true);
    expect(matchesOvertureSearch({ name: 'Ar Condicionado do Zé', category: 'automotive_repair' }, { niche })).toBe(false);
    expect(matchesOvertureSearch({ name: 'Padaria Central', category: 'bakery' }, { niche })).toBe(false);
  });

  test('uses the extra terms from the AI', () => {
    const business = { name: 'Studio Ink', category: 'tattoo_and_piercing' };
    expect(matchesOvertureSearch(business, { niche: 'estúdio de tatuagem' })).toBe(false);
    expect(matchesOvertureSearch(business, { niche: 'estúdio de tatuagem', terms: ['tattoo'] })).toBe(true);
  });

  test('drops generic words that would match anything', () => {
    expect(cleanSearchTerms(['loja', 'Serviços', 'HVAC', 'x'])).toEqual(['hvac']);
  });

  test('scores a matching category as a strong fit for the daily list', () => {
    expect(analyzeProspect({ ...empty, niche, name: 'Frigelar', category: 'hvac_service' }).fitScore).toBeGreaterThanOrEqual(80);
  });

  test('leaves the clothing rules unchanged', () => {
    expect(matchesOvertureSearch({ name: 'Ótica Moda', category: 'optical_store' }, { niche: 'loja de roupas', terms: ['otica'] })).toBe(false);
  });
});
