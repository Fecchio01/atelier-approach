'use client';

import { FormEvent, useState, type RefObject } from 'react';
import { SlidersHorizontalIcon } from '@phosphor-icons/react';

import type { ExternalBusiness } from '@/lib/osm';
import { REGIONS } from '@/lib/regions';
import { Button, Field, fieldClass } from './ui';
import { Sheet } from './ui/sheet';

export type SearchResultBatch = {
  businesses: ExternalBusiness[];
  searchId: string;
  hasMore: boolean;
};

/** `limit` is the daily one of paid lookups; `wait` the one of searches per minute. */
export type SearchFailure = { kind: 'limit' | 'wait' | 'error'; message: string };

type SearchFormProps = {
  formRef?: RefObject<HTMLFormElement | null>;
  onResults: (batch: SearchResultBatch) => void;
  onSearchStart: (submittedFilters: SearchFilters) => void;
  onFailure: (failure: SearchFailure) => void;
  filters: SearchFilters;
  onFiltersChange: (filters: SearchFilters) => void;
};

export type SearchFilters = {
  niche: string;
  businessName: string;
  country: string;
  region: string;
  city: string;
  includeWorked: boolean;
};

export const DEFAULT_SEARCH_FILTERS: SearchFilters = {
  niche: '', businessName: '', country: 'BR', region: '', city: '', includeWorked: false
};
export function SearchForm({ formRef, onResults, onSearchStart, onFailure, filters, onFiltersChange }: SearchFormProps) {
  const [advanced, setAdvanced] = useState(false);
  const [isLoading, setIsLoading] = useState(false);
  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const formData = new FormData(event.currentTarget);
    const niche = String(formData.get('niche') ?? '').trim();
    const businessName = String(formData.get('businessName') ?? '').trim();
    const country = String(formData.get('country') ?? 'BR');
    const region = String(formData.get('region') ?? '');
    const city = String(formData.get('city') ?? '').trim();
    const includeWorked = formData.get('includeWorked') === 'on';
    const isNational = country === 'BR' && !region;
    const params = new URLSearchParams({
      niche,
      businessName,
      country,
      region,
      city,
      includeWorked: String(includeWorked),
      national: String(isNational)
    });

    onSearchStart({ niche, businessName, country, region, city, includeWorked });
    setAdvanced(false);
    setIsLoading(true);
    let kind: SearchFailure['kind'] = 'error';

    try {
      const response = await fetch(`/api/search?${params}`);
      // A server timeout returns an error page instead of JSON.
      const payload = (await response.json().catch(() => ({ error: 'A pesquisa demorou mais do que o esperado. Tente de novo ou escolha um estado e uma cidade.' }))) as Partial<SearchResultBatch> & { error?: string };

      if (response.status === 429) kind = response.headers.get('Retry-After') ? 'wait' : 'limit';
      if (!response.ok || !payload.businesses || typeof payload.searchId !== 'string' || typeof payload.hasMore !== 'boolean') {
        throw new Error(payload.error ?? 'Não foi possível concluir a pesquisa.');
      }

      onResults({ businesses: payload.businesses, searchId: payload.searchId, hasMore: payload.hasMore });
    } catch (requestError) {
      // A request that never left has the browser's own message, in English.
      const message = requestError instanceof TypeError ? 'Sem conexão. Confira a internet e tente de novo.'
        : requestError instanceof Error ? requestError.message : 'Não foi possível concluir a pesquisa.';
      onFailure({ kind, message });
    } finally {
      setIsLoading(false);
    }
  }

  const extras = [filters.businessName.trim() ? `Nome: ${filters.businessName.trim()}` : null, filters.includeWorked ? 'Com as já trabalhadas' : null].filter(Boolean);

  return (
    <form ref={formRef} aria-busy={isLoading} className="mt-4 min-w-0" onSubmit={handleSubmit}>
      <div className="grid min-w-0 grid-cols-2 items-end gap-3 md:grid-cols-[2fr_1.2fr_1.2fr_auto]">
        <Field className="col-span-2 md:col-span-1" label="Nicho" name="niche" required={!filters.businessName.trim()} maxLength={80} value={filters.niche}
          onChange={(event) => onFiltersChange({ ...filters, niche: event.target.value })} placeholder="Ex.: barbearia" />
        <label className="grid min-w-0 gap-1.5 text-body font-medium text-ink">
          Região / estado
          <select name="region" value={filters.region} onChange={(event) => onFiltersChange({ ...filters, region: event.target.value, city: '' })} className={`${fieldClass} font-normal`}>
            <option value="">Todos os estados</option>
            {REGIONS.map((option) => <option key={option.value} value={option.value}>{option.label}</option>)}
          </select>
        </label>
        <Field label="Cidade (opcional)" name="city" disabled={!filters.region} value={filters.city}
          onChange={(event) => onFiltersChange({ ...filters, city: event.target.value })} placeholder={filters.region ? 'Ex.: Campinas' : 'Escolha o estado'} className="disabled:[&_input]:opacity-45" />
        <Button type="submit" variant="primary" disabled={isLoading} className="col-span-2 md:col-span-1">{isLoading ? 'Pesquisando…' : 'Pesquisar'}</Button>
      </div>
      <div className="mt-1 flex flex-wrap items-center gap-x-3">
        <Button variant="quiet" className="-ml-4" aria-haspopup="dialog" onClick={() => setAdvanced(true)}><SlidersHorizontalIcon size={18} aria-hidden="true" />Mais filtros</Button>
        {extras.length ? <p className="min-w-0 text-caption text-ink-3 [overflow-wrap:anywhere]">{extras.join(' · ')}</p> : null}
      </div>
      {/* Closed, the fields stay in the form and are sent with it. */}
      <Sheet open={advanced} onClose={() => setAdvanced(false)} title="Mais filtros">
        <div className="mt-3 grid gap-4">
          <Field label="Nome da empresa (opcional)" name="businessName" maxLength={120} value={filters.businessName}
            onChange={(event) => onFiltersChange({ ...filters, businessName: event.target.value })} placeholder="Ex.: Barbearia do João"
            hint="Com o nome, a busca acha a empresa mesmo fora do nicho." />
          <label className="grid gap-1.5 text-body font-medium text-ink">
            País
            <select name="country" required value={filters.country} onChange={(event) => onFiltersChange({ ...filters, country: event.target.value })} className={`${fieldClass} font-normal`}>
              <option value="BR">Brasil</option>
            </select>
          </label>
          <label className="flex min-h-tap items-center gap-3 text-body text-ink">
            <input name="includeWorked" checked={filters.includeWorked} onChange={(event) => onFiltersChange({ ...filters, includeWorked: event.target.checked })} type="checkbox" className="size-5 shrink-0 accent-[var(--ui-brand)]" />
            Mostrar empresas já trabalhadas
          </label>
          <div className="flex justify-end"><Button onClick={() => setAdvanced(false)}>Pronto</Button></div>
        </div>
      </Sheet>
    </form>
  );
}
