import { describe, expect, test } from 'vitest';
import { analyzeProspect } from '../../lib/research/autonomous';
import { dataQualityScore } from '../../lib/lead-score';
import { matchesOvertureSearch } from '../../lib/overture';

const base = { address: null, phone: null, website: null, instagram: null, whatsapp: null, latitude: null, longitude: null, status: 'NEW' as const };

describe('research quality for clothing stores', () => {
  test('a clothing store category scores as a strong niche fit', () => {
    const fit = analyzeProspect({ ...base, niche: 'loja de roupa', name: 'Tereré Top', category: 'clothing_store' }).fitScore;
    expect(fit).toBeGreaterThanOrEqual(80);
  });

  test('a bridal shop is neither a match nor a strong fit', () => {
    expect(matchesOvertureSearch({ name: 'Nadja Noivas', category: 'bridal_shop', categoryHierarchy: 'retail fashion bridal_shop' }, { niche: 'loja de roupa' })).toBe(false);
    expect(analyzeProspect({ ...base, niche: 'loja de roupa', name: 'Nadja Noivas', category: 'bridal_shop' }).fitScore).toBeLessThan(80);
  });
});

describe('dataQualityScore', () => {
  test('ranks a company with Instagram, site and phone above a bare phone', () => {
    const rich = { osmId: 'a', name: 'A', phone: '+5551999999999', website: 'https://a.com', instagram: 'https://instagram.com/a', source: 'Overture' };
    const bare = { osmId: 'b', name: 'B', phone: '+555132591163', website: null, instagram: null, source: 'Overture' };
    expect(dataQualityScore(rich as never)).toBeGreaterThan(dataQualityScore(bare as never));
  });
});
