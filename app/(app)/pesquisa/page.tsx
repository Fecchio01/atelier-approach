'use client';

import { useEffect, useMemo, useRef, useState } from 'react';

import { LeadCard } from '@/components/lead-card';
import { DEFAULT_SEARCH_FILTERS, SearchForm, type SearchFilters, type SearchResultBatch } from '@/components/search-form';
import { PageHeading, Surface } from '@/components/ui';
import { approachabilityRank, compareProspects, dataQualityScore, scoreBusiness } from '@/lib/lead-score';
import type { ExternalBusiness } from '@/lib/osm';
import { unitLabels, withoutRepeats } from '@/lib/unit-label';

type ScoredBusiness = ExternalBusiness & ReturnType<typeof scoreBusiness>;
type SearchSnapshot = {
  businesses: ScoredBusiness[];
  hasSearched: boolean;
  searchId: string | null;
  hasMore: boolean;
  filters: SearchFilters;
  page: number;
};

let savedSearch: SearchSnapshot | null = null;
const SEARCH_SCROLL_KEY = 'atelier-approach:search-scroll';
const PAGE_SIZE = 30;
// Companies whose official site was already read in this search.
let readSites = new Set<string>();

function scoreAndSort(businesses: ExternalBusiness[]) {
  return withoutRepeats(businesses
    .map((business) => ({ ...business, ...scoreBusiness(business) }))
    .sort((first, second) => compareProspects(first, second) || dataQualityScore(second) - dataQualityScore(first) || approachabilityRank(first) - approachabilityRank(second) || first.name.localeCompare(second.name, 'pt-BR')));
}

export default function PesquisaPage() {
  const [businesses, setBusinesses] = useState<ScoredBusiness[]>([]);
  const [hasSearched, setHasSearched] = useState(false);
  const [searchId, setSearchId] = useState<string | null>(null);
  const [hasMore, setHasMore] = useState(false);
  const [isLoadingMore, setIsLoadingMore] = useState(false);
  const [continuationError, setContinuationError] = useState<string | null>(null);
  const [filters, setFilters] = useState<SearchFilters>(DEFAULT_SEARCH_FILTERS);
  const [isRestored, setIsRestored] = useState(false);
  const [page, setPage] = useState(1);
  const resultsTop = useRef<HTMLDivElement>(null);
  const searchGeneration = useRef(0);
  const restoredScrollY = useRef(0);

  useEffect(() => {
    if (savedSearch) {
      const scrollY = Number(sessionStorage.getItem(SEARCH_SCROLL_KEY));
      restoredScrollY.current = Number.isFinite(scrollY) ? scrollY : 0;
      setBusinesses(savedSearch.businesses);
      setHasSearched(savedSearch.hasSearched);
      setSearchId(savedSearch.searchId);
      setHasMore(savedSearch.hasMore);
      setFilters(savedSearch.filters);
      setPage(savedSearch.page);
    }
    setIsRestored(true);
  }, []);

  useEffect(() => {
    if (!isRestored) return;
    savedSearch = { businesses, hasSearched, searchId, hasMore, filters, page };
  }, [isRestored, businesses, hasSearched, searchId, hasMore, filters, page]);

  const pageCount = Math.max(1, Math.ceil(businesses.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const pageItems = businesses.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);
  const unread = pageItems.filter((business) => business.source === 'Foursquare' && business.website && !readSites.has(business.osmId));
  const units = useMemo(() => unitLabels(businesses), [businesses]);
  const unreadKey = unread.map((business) => business.osmId).join(',');

  // The official sites (WhatsApp, Instagram, photo) are read for the page on screen.
  useEffect(() => {
    if (!unreadKey) return;
    const requested = new Set(unreadKey.split(','));
    const generation = searchGeneration.current;
    const asked = unread;
    requested.forEach((osmId) => readSites.add(osmId));
    void fetch('/api/search/contacts', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ businesses: asked }) })
      .then((response) => response.ok ? response.json() as Promise<{ businesses: ExternalBusiness[] }> : null)
      .then((payload) => {
        if (!payload || generation !== searchGeneration.current) return;
        const found = new Map(payload.businesses.map((business) => [business.osmId, business]));
        // A listing the official site does not confirm as a unit is dropped.
        setBusinesses((previous) => previous.flatMap((business) => {
          if (!requested.has(business.osmId)) return [business];
          const update = found.get(business.osmId);
          if (!update) return [];
          const merged = { ...business, ...update };
          return [{ ...merged, ...scoreBusiness(merged) }];
        }));
      })
      .catch(() => { /* the page still shows what the base published */ });
    // unreadKey stands for the page's unread companies.
  }, [unreadKey]);

  /** Approached companies leave the list on a page change, so the next ones move up. */
  function goToPage(target: number) {
    const done = (business: ScoredBusiness) => !filters.includeWorked && Boolean(business.alreadyWorked);
    const pageCleared = pageItems.length > 0 && pageItems.every(done);
    setBusinesses((previous) => previous.filter((business) => !done(business)));
    setPage(pageCleared && target > currentPage ? currentPage : target);
    resultsTop.current?.scrollIntoView({ block: 'start' });
  }

  useEffect(() => {
    if (!isRestored) return;
    const firstFrame = requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        window.scrollTo(0, restoredScrollY.current);
      });
    });
    const rememberScroll = () => {
      sessionStorage.setItem(SEARCH_SCROLL_KEY, String(window.scrollY));
    };
    window.addEventListener('atelier:save-search-scroll', rememberScroll);
    window.addEventListener('popstate', rememberScroll);
    return () => {
      cancelAnimationFrame(firstFrame);
      window.removeEventListener('atelier:save-search-scroll', rememberScroll);
      window.removeEventListener('popstate', rememberScroll);
    };
  }, [isRestored]);

  function handleApproached(osmId: string, crmHref: string) {
    sessionStorage.setItem(SEARCH_SCROLL_KEY, String(window.scrollY));
    const markWorked = (business: ScoredBusiness) => business.osmId === osmId ? { ...business, alreadyWorked: true, crmHref } : business;
    if (savedSearch) savedSearch.businesses = savedSearch.businesses.map(markWorked);
    setBusinesses((previous) => previous.map(markWorked));
  }

  async function handleDiscard(osmId: string) {
    const company = businesses.find((business) => business.osmId === osmId);
    const response = await fetch('/api/research/dismissals', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ osmId, name: company?.name, phone: company?.phone, address: company?.address })
    });
    if (response.status !== 204) {
      const payload = await response.json().catch(() => ({})) as { error?: string };
      throw new Error(payload.error ?? 'Não foi possível descartar a empresa. Tente novamente.');
    }

    sessionStorage.setItem(SEARCH_SCROLL_KEY, String(window.scrollY));
    if (savedSearch) savedSearch.businesses = savedSearch.businesses.filter((business) => business.osmId !== osmId);
    setBusinesses((previous) => previous.filter((business) => business.osmId !== osmId));
  }

  function handleSearchStart(submittedFilters: SearchFilters) {
    sessionStorage.setItem(SEARCH_SCROLL_KEY, '0');
    searchGeneration.current += 1;
    readSites = new Set();
    setPage(1);
    setHasSearched(false);
    setBusinesses([]);
    setSearchId(null);
    setHasMore(false);
    setIsLoadingMore(false);
    setContinuationError(null);
  }

  function handleResults(batch: SearchResultBatch) {
    setHasSearched(true);
    setBusinesses(scoreAndSort(batch.businesses));
    setSearchId(batch.searchId);
    setHasMore(batch.hasMore);
  }

  function handleFailure() {
    setHasSearched(false);
    setBusinesses([]);
    setSearchId(null);
    setHasMore(false);
  }

  async function loadMoreBusinesses() {
    if (!searchId || !hasMore || isLoadingMore) return;

    const requestGeneration = searchGeneration.current;
    setIsLoadingMore(true);
    setContinuationError(null);
    try {
      const response = await fetch(`/api/search?searchId=${encodeURIComponent(searchId)}`);
      // A server timeout returns an error page instead of JSON.
      const payload = (await response.json().catch(() => ({ error: 'A pesquisa demorou mais do que o esperado. Tente de novo ou escolha um estado e uma cidade.' }))) as Partial<SearchResultBatch> & { error?: string };
      if (requestGeneration !== searchGeneration.current) return;

      if (response.status === 410) {
        setSearchId(null);
        setHasMore(false);
        setContinuationError('Esta pesquisa expirou. Faça uma nova pesquisa para continuar.');
        return;
      }
      if (!response.ok || !payload.businesses || typeof payload.searchId !== 'string' || typeof payload.hasMore !== 'boolean') {
        throw new Error(payload.error ?? 'Não foi possível buscar mais empresas.');
      }

      const nextBusinesses = scoreAndSort(payload.businesses);
      setBusinesses((previous) => {
        const byOsmId = new Map(previous.map((business) => [business.osmId, business]));
        for (const business of nextBusinesses) byOsmId.set(business.osmId, business);
        return [...byOsmId.values()].sort((first, second) => compareProspects(first, second) || dataQualityScore(second) - dataQualityScore(first) || approachabilityRank(first) - approachabilityRank(second) || first.name.localeCompare(second.name, 'pt-BR'));
      });
      setSearchId(payload.searchId);
      setHasMore(payload.hasMore);
    } catch (requestError) {
      if (requestGeneration !== searchGeneration.current) return;
      setContinuationError(requestError instanceof Error ? requestError.message : 'Não foi possível buscar mais empresas.');
    } finally {
      if (requestGeneration === searchGeneration.current) setIsLoadingMore(false);
    }
  }

  const newProspectCount = businesses.filter((business) => !business.alreadyWorked).length;

  return (
    <section className="mx-auto max-w-6xl px-5 py-12 md:px-8">
      <PageHeading eyebrow="Pesquisa de prospecção" title="Encontre novas empresas." description="Empresas abertas, priorizadas pelos canais de contato disponíveis. Empresas já trabalhadas ficam fora da busca padrão." />

      <div className="mt-8">
        <SearchForm onResults={handleResults} onSearchStart={handleSearchStart} onFailure={handleFailure} filters={filters} onFiltersChange={setFilters} />
      </div>

      <div className="mt-10">
        {hasSearched && businesses.length === 0 && !hasMore ? <Surface className="p-5 text-white/65"><p>Nenhum novo prospect encontrado para esta busca.</p><p className="mt-1 text-sm text-white/50">Tente pesquisar outro estado ou cidade.</p></Surface> : null}
        {businesses.length ? (
          <>
            <div ref={resultsTop} />
            <p className="mb-4 text-sm text-white/65">{newProspectCount.toLocaleString('pt-BR')} prospect{newProspectCount === 1 ? '' : 's'} novo{newProspectCount === 1 ? '' : 's'}, em ordem de prioridade. Página {currentPage} de {pageCount}.</p>
            {/* items-start: opening one card does not stretch the others. */}
            <div className="grid items-start gap-4 md:grid-cols-2 xl:grid-cols-3">
              {pageItems.map((business) => (
                <LeadCard key={business.osmId} business={business} result={business} unit={units.get(business.osmId)} onApproached={handleApproached} onDiscard={handleDiscard} />
              ))}
            </div>
            {pageCount > 1 ? (
              <nav aria-label="Páginas de resultados" className="mt-6 flex flex-wrap items-center justify-center gap-3">
                <button type="button" disabled={currentPage === 1} onClick={() => goToPage(currentPage - 1)} className="min-h-11 rounded-lg border border-white/15 px-5 text-sm font-semibold hover:border-white/40 disabled:opacity-40">Anterior</button>
                <span className="text-sm text-white/65">Página {currentPage} de {pageCount}</span>
                <button type="button" disabled={currentPage === pageCount} onClick={() => goToPage(currentPage + 1)} className="min-h-11 rounded-lg bg-[var(--atelier-green)] px-5 text-sm font-semibold text-black hover:bg-[var(--atelier-green-hover)] disabled:opacity-40">Próxima</button>
              </nav>
            ) : null}
          </>
        ) : null}
        {continuationError ? <p role="alert" className="mt-6 rounded-lg border border-red-300/30 bg-[#281a1e] p-3 text-sm leading-6 text-red-100">{continuationError}</p> : null}
        {hasMore ? (
          <div className="mt-6 flex justify-center">
            <button type="button" disabled={isLoadingMore} onClick={loadMoreBusinesses} className="min-h-11 rounded-lg bg-[var(--atelier-green)] px-5 text-sm font-semibold text-black transition-[transform,opacity] duration-[var(--atelier-motion-duration)] ease-[var(--atelier-motion-easing)] hover:bg-[var(--atelier-green-hover)] active:scale-[0.98] disabled:cursor-wait disabled:opacity-60">
              {isLoadingMore ? 'Buscando mais empresas…' : 'Carregar mais empresas'}
            </button>
          </div>
        ) : null}
      </div>

      <p className="mt-10 text-xs text-white/45">
        Empresas: <a className="underline underline-offset-2 hover:text-white" href="https://overturemaps.org/">Overture Maps Foundation</a> e <a className="underline underline-offset-2 hover:text-white" href="https://opensource.foursquare.com/os-places/">Foursquare OS Places</a>. Limites geográficos: © <a className="underline underline-offset-2 hover:text-white" href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>.
      </p>
    </section>
  );
}
