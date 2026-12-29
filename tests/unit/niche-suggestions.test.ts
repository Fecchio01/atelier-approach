import { describe, expect, test } from 'vitest';

import { recentSearchesKey, rememberSearch, suggestedNiches } from '../../lib/research/suggestions';

describe('niches offered on an empty search', () => {
  test('start with who the company says it sells to, then the routine, then common ones', () => {
    const offered = suggestedNiches({ audience: 'Restaurantes, clínicas e lojas' }, ['3x barbearia', 'Restaurantes']);
    expect(offered.slice(0, 4)).toEqual(['restaurantes', 'clínicas', 'lojas', 'barbearia']);
    expect(offered).toHaveLength(8);
    expect(new Set(offered).size).toBe(8);
  });

  test('ignores descriptions that are not a niche', () => {
    expect(suggestedNiches({ audience: 'Quem precisa vender mais e não tem tempo para atender' }, [])[0]).toBe('barbearia');
    expect(suggestedNiches(null, []).length).toBeGreaterThan(0);
  });
});

describe('recent searches', () => {
  test('are kept apart for each account', () => {
    expect(recentSearchesKey('ana')).not.toBe(recentSearchesKey('bia'));
  });

  test('put the newest first, without repeating one, and keep six', () => {
    let list = rememberSearch([], { niche: 'barbearia', region: 'Campinas, SP', city: 'Campinas' });
    list = rememberSearch(list, { niche: 'academia', region: '', city: '' });
    list = rememberSearch(list, { niche: 'Barbearia', region: 'Campinas, SP', city: 'campinas' });
    expect(list.map(({ niche }) => niche)).toEqual(['Barbearia', 'academia']);
    for (let index = 0; index < 9; index += 1) list = rememberSearch(list, { niche: `nicho ${index}`, region: '', city: '' });
    expect(list).toHaveLength(6);
  });
});
