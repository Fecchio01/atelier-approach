/*
 * Shortcuts of the empty search: niches that make sense for this company and what
 * this person searched lately. Runs in the browser too.
 */
const COMMON = ['barbearia', 'salão de beleza', 'clínica odontológica', 'academia', 'cafeteria', 'restaurante', 'pet shop', 'oficina mecânica'];

export type RecentSearch = { niche: string; region: string; city: string };

const fold = (value: string) => value.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().toLocaleLowerCase('pt-BR');

export function suggestedNiches(company: { audience?: string | null } | null, routineNiches: string[]) {
  // "Restaurantes, clínicas e lojas" is a list of niches; a whole sentence is not.
  const audience = (company?.audience ?? '').split(/[,;/]|\s+e\s+/)
    .map((part) => part.trim().replace(/\.$/, ''))
    .filter((part) => part.length >= 3 && part.length <= 30 && part.split(/\s+/).length <= 3);
  const routine = routineNiches.map((entry) => entry.replace(/^\s*\d{1,2}\s*x\s+/i, ''));
  const seen = new Set<string>();
  return [...audience, ...routine, ...COMMON]
    .map((niche) => niche.toLocaleLowerCase('pt-BR'))
    .filter((niche) => !seen.has(fold(niche)) && Boolean(seen.add(fold(niche))))
    .slice(0, 8);
}

export const recentSearchesKey = (userId: string) => `arvello:recent-searches:${userId}`;

export function rememberSearch(list: RecentSearch[], search: RecentSearch) {
  const same = (other: RecentSearch) => fold(other.niche) === fold(search.niche) && other.region === search.region && fold(other.city) === fold(search.city);
  return [search, ...list.filter((other) => !same(other))].slice(0, 6);
}
