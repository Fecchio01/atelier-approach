import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

import { expect, test } from 'vitest';
import { DEFAULT_SEARCH_FILTERS } from '../../components/search-form';

test('offers Brazil as a country and derives national search without a radius', () => {
  const formSource = readFileSync(resolve(process.cwd(), 'components/search-form.tsx'), 'utf8');

  expect(formSource).toContain('<option value="BR">Brasil</option>');
  expect(formSource).toContain("const isNational = country === 'BR' && !region;");
  expect(formSource).not.toContain('Raio (km)');
});

test('submits the actual selected form values so restored browser selections are honored', () => {
  const formSource = readFileSync(resolve(process.cwd(), 'components/search-form.tsx'), 'utf8');

  expect(formSource).toContain('new FormData(event.currentTarget)');
  expect(formSource.indexOf('const formData = new FormData(event.currentTarget);')).toBeLessThan(formSource.indexOf('onSearchStart({'));
  expect(formSource).toContain("const region = String(formData.get('region') ?? '');");
  expect(formSource).toContain('value={filters.region}');
  expect(formSource).not.toContain('defaultValue=""');
  expect(formSource).toContain("const isNational = country === 'BR' && !region;");
});

test('starts with no niche selected and lets the user enter one', () => {
  const formSource = readFileSync(resolve(process.cwd(), 'components/search-form.tsx'), 'utf8');

  expect(DEFAULT_SEARCH_FILTERS.niche).toBe('');
  expect(formSource).toContain('name="niche"');
  expect(formSource).not.toContain('readOnly value={FIXED_NICHE}');
  expect(formSource).toContain('Cidade (opcional)');
  expect(formSource).not.toContain('Somente com telefone');
  expect(formSource).not.toContain('Prioridade máxima');
  expect(formSource).not.toContain('Prioridade mínima');
});

test('lets the user choose a niche or search by business name independently', () => {
  const formSource = readFileSync(resolve(process.cwd(), 'components/search-form.tsx'), 'utf8');

  expect(formSource).toContain('name="niche"');
  expect(formSource).toContain('value={filters.niche}');
  expect(formSource).toContain('name="businessName"');
  expect(formSource).toContain('value={filters.businessName}');
  expect(formSource).toContain("const niche = String(formData.get('niche') ?? '').trim();");
  expect(formSource).toContain("const businessName = String(formData.get('businessName') ?? '').trim();");
  expect(formSource).toContain('niche,');
  expect(formSource).toContain('businessName,');
  expect(formSource).not.toContain('const FIXED_NICHE');
});

test('keeps niche and place in front and the other fields in a sheet of the same form', () => {
  const formSource = readFileSync(resolve(process.cwd(), 'components/search-form.tsx'), 'utf8');
  const [front, sheet] = formSource.split('<Sheet ');

  expect(front).toContain('name="niche"');
  expect(front).toContain('name="region"');
  expect(front).toContain('name="city"');
  expect(sheet).toContain('name="businessName"');
  expect(sheet).toContain('name="country"');
  expect(sheet).toContain('name="includeWorked"');
  expect(sheet).toContain('</form>');
});

test('loads progressive search batches and shows the whole list in pages', () => {
  const formSource = readFileSync(resolve(process.cwd(), 'components/search-form.tsx'), 'utf8');
  const pageSource = readFileSync(resolve(process.cwd(), 'components/research-screen.tsx'), 'utf8');

  expect(formSource).toContain('export type SearchResultBatch');
  expect(formSource).toContain('onResults: (batch: SearchResultBatch) => void');
  expect(formSource).toContain('onSearchStart({ niche, businessName, country, region, city, includeWorked });');
  expect(pageSource).toContain('businesses.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE)');
  expect(pageSource).toContain('function goToPage(target: number)');
  expect(pageSource).toContain('function handleSearchStart(submittedFilters: SearchFilters)');
  expect(pageSource).toContain('setSearchId(null);');
  expect(pageSource).toContain('fetch(`/api/search?searchId=${encodeURIComponent(searchId)}`)');
  expect(pageSource).toContain('new Map(previous.map((business) => [business.osmId, business]))');
  expect(pageSource).toContain('Carregar mais empresas');
  expect(pageSource).toContain('Buscando mais empresas…');
});

test('invalidates an in-flight continuation when a new search starts', () => {
  const pageSource = readFileSync(resolve(process.cwd(), 'components/research-screen.tsx'), 'utf8');

  expect(pageSource).toContain('const searchGeneration = useRef(0);');
  expect(pageSource).toContain('searchGeneration.current += 1;');
  expect(pageSource).toContain('const requestGeneration = searchGeneration.current;');
  expect(pageSource).toContain('if (requestGeneration !== searchGeneration.current) return;');
});
