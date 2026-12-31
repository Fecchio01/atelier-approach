'use client';

import dynamic from 'next/dynamic';
import Link from 'next/link';
import { useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';

import { LeadCard } from '@/components/lead-card';
import { contactSavedEvent, type ContactSaved } from '@/lib/contact-outcome';
import { DEFAULT_SEARCH_FILTERS, SearchForm, type SearchFailure, type SearchFilters, type SearchResultBatch } from '@/components/search-form';
import { Button, buttonClass, Card, EmptyState, Group, PageHeading, Skeleton } from '@/components/ui';
import { SegmentedControl } from '@/components/ui/segmented-control';
import type { ResearchMapProps } from '@/components/research-map';
import { approachabilityRank, compareProspects, dataQualityScore, scoreBusiness } from '@/lib/lead-score';
import type { ExternalBusiness } from '@/lib/osm';
import { unitLabels, withoutRepeats } from '@/lib/unit-label';
import { recentSearchesKey, rememberSearch, type RecentSearch } from '@/lib/research/suggestions';

type ScoredBusiness = ExternalBusiness & ReturnType<typeof scoreBusiness>;
type SearchSnapshot = {
  /** Another account in the same tab must not see this search. */
  owner: string;
  businesses: ScoredBusiness[];
  hasSearched: boolean;
  searchId: string | null;
  hasMore: boolean;
  filters: SearchFilters;
  page: number;
  view: View;
};
type View = 'list' | 'map';

// The map, and Leaflet with it, is only downloaded when someone opens it.
const ResearchMap = dynamic<ResearchMapProps<ScoredBusiness>>(
  () => import('@/components/research-map').then((module) => module.default<ScoredBusiness>, () => MapUnavailable),
  { ssr: false, loading: () => <Skeleton className="h-[62dvh] max-h-[44rem] min-h-80 w-full !rounded-card" /> }
);

function MapUnavailable({ onShowList }: ResearchMapProps<ScoredBusiness>) {
  return <Card><EmptyState title="Não foi possível abrir o mapa" description="Confira a internet. A lista continua funcionando." action={<Button onClick={onShowList}>Ver na lista</Button>} /></Card>;
}

let savedSearch: SearchSnapshot | null = null;
const SEARCH_SCROLL_KEY = 'atelier-approach:search-scroll';
const PAGE_SIZE = 30;
// Companies whose official site was already read in this search.
let readSites = new Set<string>();

/** A company with a contact just registered counts as worked, until that answer is undone. */
function withContact<T extends ExternalBusiness & { workedHere?: boolean }>(business: T, { leadId, target, undone }: ContactSaved): T {
  if (!('business' in target) || target.business.osmId !== business.osmId) return business;
  // Undoing only takes back what a contact marked: a company that was already in the funnel stays there.
  if (undone) return business.workedHere ? { ...business, workedHere: false, alreadyWorked: false, crmHref: undefined } : business;
  return business.alreadyWorked ? business : { ...business, workedHere: true, alreadyWorked: true, crmHref: `/crm?lead=${encodeURIComponent(leadId)}` };
}

// The answer may be given after leaving this screen, so the remembered list follows it from here.
if (typeof window !== 'undefined') {
  window.addEventListener(contactSavedEvent, (event) => {
    const { detail } = event as CustomEvent<ContactSaved>;
    if (savedSearch) savedSearch.businesses = savedSearch.businesses.map((business) => withContact(business, detail));
  });
}

function scoreAndSort(businesses: ExternalBusiness[]) {
  return withoutRepeats(businesses
    .map((business) => ({ ...business, ...scoreBusiness(business) }))
    .sort((first, second) => compareProspects(first, second) || dataQualityScore(second) - dataQualityScore(first) || approachabilityRank(first) - approachabilityRank(second) || first.name.localeCompare(second.name, 'pt-BR')));
}

export function ResearchScreen({ userId, suggestions, initialNiche = '', mapKey = null }: { userId: string; suggestions: string[]; initialNiche?: string; mapKey?: string | null }) {
  const [view, setView] = useState<View>('list');
  const [openOnMap, setOpenOnMap] = useState<string | null>(null);
  const [isSearching, setIsSearching] = useState(false);
  const [failure, setFailure] = useState<SearchFailure | null>(null);
  const [recent, setRecent] = useState<RecentSearch[]>([]);
  const form = useRef<HTMLFormElement>(null);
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
    try {
      const stored = JSON.parse(window.localStorage.getItem(recentSearchesKey(userId)) ?? '[]') as unknown;
      if (Array.isArray(stored)) setRecent(stored as RecentSearch[]);
    } catch { /* storage can be unavailable */ }
    // A niche brought from another screen only fills the field: nothing is searched on its own.
    if (initialNiche) setFilters({ ...DEFAULT_SEARCH_FILTERS, niche: initialNiche });
    else if (savedSearch?.owner === userId) {
      const scrollY = Number(sessionStorage.getItem(SEARCH_SCROLL_KEY));
      restoredScrollY.current = Number.isFinite(scrollY) ? scrollY : 0;
      setBusinesses(savedSearch.businesses);
      setHasSearched(savedSearch.hasSearched);
      setSearchId(savedSearch.searchId);
      setHasMore(savedSearch.hasMore);
      setFilters(savedSearch.filters);
      setPage(savedSearch.page);
      setView(savedSearch.view);
    }
    setIsRestored(true);
  }, []);

  // Kept here and not only in the card, which is gone after a page change.
  useEffect(() => {
    const answered = (event: Event) => {
      const { detail } = event as CustomEvent<ContactSaved>;
      setBusinesses((previous) => previous.map((business) => withContact(business, detail)));
    };
    window.addEventListener(contactSavedEvent, answered);
    return () => window.removeEventListener(contactSavedEvent, answered);
  }, []);

  useEffect(() => {
    if (!isRestored) return;
    savedSearch = { owner: userId, businesses, hasSearched, searchId, hasMore, filters, page, view };
  }, [isRestored, userId, businesses, hasSearched, searchId, hasMore, filters, page, view]);

  const pageCount = Math.max(1, Math.ceil(businesses.length / PAGE_SIZE));
  const currentPage = Math.min(page, pageCount);
  const pageItems = businesses.slice((currentPage - 1) * PAGE_SIZE, currentPage * PAGE_SIZE);
  const showMap = mapKey !== null && view === 'map';
  // What is in front of the person: the page of the list, or the card open on the map.
  const onScreen = showMap ? businesses.filter((business) => business.osmId === openOnMap) : pageItems;
  const unread = onScreen.filter((business) => business.source === 'Foursquare' && business.website && !readSites.has(business.osmId));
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
    setFailure(null);
    setIsSearching(true);
  }

  function handleResults(batch: SearchResultBatch) {
    setHasSearched(true);
    setBusinesses(scoreAndSort(batch.businesses));
    setSearchId(batch.searchId);
    setHasMore(batch.hasMore);
    setIsSearching(false);
    remember(filters);
  }

  function remember({ niche, region, city }: SearchFilters) {
    if (!niche.trim()) return;
    const next = rememberSearch(recent, { niche: niche.trim(), region, city: city.trim() });
    setRecent(next);
    try { window.localStorage.setItem(recentSearchesKey(userId), JSON.stringify(next)); } catch { /* storage can be unavailable */ }
  }

  function repeat(search: RecentSearch) {
    // The form reads its own fields, so they have to be on screen before it is sent.
    flushSync(() => setFilters({ ...DEFAULT_SEARCH_FILTERS, ...search, includeWorked: filters.includeWorked }));
    form.current?.requestSubmit();
  }

  function suggest(niche: string) {
    flushSync(() => setFilters({ ...filters, niche, businessName: '' }));
    form.current?.querySelector<HTMLButtonElement>('button[type=submit]')?.focus();
  }

  function handleFailure(next: SearchFailure) {
    setIsSearching(false);
    setFailure(next);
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

  const card = (business: ScoredBusiness) => <LeadCard key={business.osmId} business={business} result={business} unit={units.get(business.osmId)} onApproached={handleApproached} onDiscard={handleDiscard} />;

  const newProspectCount = businesses.filter((business) => !business.alreadyWorked).length;

  const nothingFound = hasSearched && businesses.length === 0 && !hasMore;

  return (
    <section className="mx-auto max-w-5xl space-y-section p-page pt-6 md:pt-10">
      <div>
        <PageHeading eyebrow="Pesquisa" title="Encontre empresas" description="Diga o nicho e o lugar. Quem já está no funil ou foi descartado fica de fora." />
        <SearchForm formRef={form} onResults={handleResults} onSearchStart={handleSearchStart} onFailure={handleFailure} filters={filters} onFiltersChange={setFilters} />
      </div>

      {isSearching ? (
        <div role="status" className="space-y-3">
          <p className="text-body text-ink-3">Procurando empresas. Pode levar até um minuto.</p>
          <div className="grid gap-3 md:grid-cols-2">{[0, 1, 2, 3].map((index) => <Skeleton key={index} className="h-44 !rounded-card" />)}</div>
        </div>
      ) : null}

      {failure ? (
        <Card className="p-4">
          <div role="alert">
            <h2 className="text-headline font-semibold text-ink">{failureTitles[failure.kind]}</h2>
            <p className="mt-1 text-body text-ink-3">{failure.message}</p>
          </div>
          <div className="mt-3 flex flex-wrap gap-2">
            {failure.kind === 'limit'
              ? <Link href="/agentes" className={buttonClass('secondary')}>Ver a lista de hoje do Darwin</Link>
              : <Button onClick={() => form.current?.requestSubmit()}>Tentar de novo</Button>}
          </div>
        </Card>
      ) : null}

      {nothingFound ? <Card><EmptyState title="Nenhuma empresa nova nesta busca" description="Tente outra cidade ou estado, outro nicho, ou mostre as já trabalhadas em Mais filtros." /></Card> : null}

      {businesses.length ? (
        <div>
          <div ref={resultsTop} />
          {mapKey ? (
            <div className="mb-3 max-w-xs">
              <SegmentedControl label="Ver resultados como" value={view} onChange={setView} options={[{ value: 'list', label: 'Lista' }, { value: 'map', label: 'Mapa' }]} />
            </div>
          ) : null}
          <p className="mb-3 px-1 text-body text-ink-3">{newProspectCount.toLocaleString('pt-BR')} empresa{newProspectCount === 1 ? '' : 's'} nova{newProspectCount === 1 ? '' : 's'}, em ordem de prioridade.{!showMap && pageCount > 1 ? ` Página ${currentPage} de ${pageCount}.` : ''}</p>
          {showMap ? (
            <ResearchMap apiKey={mapKey} businesses={businesses} units={units} renderCard={card} onOpen={setOpenOnMap} onShowList={() => setView('list')} />
          ) : (
            <>
              {/* items-start: opening one card does not stretch the others. */}
              <div className="grid items-start gap-3 md:grid-cols-2">{pageItems.map(card)}</div>
              {pageCount > 1 ? (
                <nav aria-label="Páginas de resultados" className="mt-4 flex flex-wrap items-center justify-center gap-3">
                  <Button disabled={currentPage === 1} onClick={() => goToPage(currentPage - 1)}>Anterior</Button>
                  <span className="text-body text-ink-3">Página {currentPage} de {pageCount}</span>
                  <Button disabled={currentPage === pageCount} onClick={() => goToPage(currentPage + 1)}>Próxima</Button>
                </nav>
              ) : null}
            </>
          )}
        </div>
      ) : null}
      {continuationError ? <p role="alert" className="rounded-card bg-danger/10 px-4 py-3 text-body text-danger">{continuationError}</p> : null}
      {hasMore ? (
        <div className="flex justify-center">
          <Button disabled={isLoadingMore} onClick={loadMoreBusinesses}>{isLoadingMore ? 'Buscando mais empresas…' : 'Carregar mais empresas'}</Button>
        </div>
      ) : null}

      {isRestored && !isSearching && !businesses.length ? (
        <>
          {recent.length ? (
            <Group title="Buscas recentes">
              {recent.map((search) => (
                <li key={`${search.niche}|${search.region}|${search.city}`} className="border-t border-line first:border-t-0">
                  <button type="button" onClick={() => repeat(search)} className="flex min-h-14 w-full flex-col justify-center px-4 py-2 text-left hover:bg-surface-2">
                    <span className="text-body font-semibold text-ink">{search.niche}</span>
                    <span className="text-caption text-ink-3">{search.city ? `${search.city}, ${search.region.split(',')[1]?.trim() ?? search.region}` : search.region || 'Todo o Brasil'}</span>
                  </button>
                </li>
              ))}
            </Group>
          ) : null}
          <div>
            <h2 className="px-1 pb-2 text-caption font-semibold text-ink-3">Nichos sugeridos</h2>
            <div className="flex flex-wrap gap-2">{suggestions.map((niche) => <Button key={niche} className="!rounded-full !font-normal" onClick={() => suggest(niche)}>{niche}</Button>)}</div>
          </div>
        </>
      ) : null}

      <p className="text-caption text-ink-3">
        Empresas: <a className="underline underline-offset-2 hover:text-ink" href="https://overturemaps.org/">Overture Maps Foundation</a> e <a className="underline underline-offset-2 hover:text-ink" href="https://opensource.foursquare.com/os-places/">Foursquare OS Places</a>. Limites geográficos: © <a className="underline underline-offset-2 hover:text-ink" href="https://www.openstreetmap.org/copyright">OpenStreetMap contributors</a>.
      </p>
    </section>
  );
}

const failureTitles: Record<SearchFailure['kind'], string> = {
  limit: 'Limite de buscas de hoje atingido',
  wait: 'Muitas buscas seguidas',
  error: 'A pesquisa não terminou'
};
