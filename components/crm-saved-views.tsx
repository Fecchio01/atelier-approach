'use client';

import { useEffect, useMemo, useState, type FormEvent } from 'react';
import { CheckCircleIcon, PencilSimpleIcon, TrashIcon, XCircleIcon } from '@phosphor-icons/react';
import {
  parseCrmSavedViewFilters,
  sameCrmSavedViewFilters,
  type CrmSavedViewFilters,
  type CrmSavedViewRecord,
  type CrmSavedViewScope
} from '@/lib/crm-saved-views';

export type CrmSavedViewPreset = {
  id: string;
  name: string;
  filters: CrmSavedViewFilters;
  disabled?: boolean;
};

type Props = {
  scope: CrmSavedViewScope;
  currentFilters: CrmSavedViewFilters;
  presets: CrmSavedViewPreset[];
  enabled?: boolean;
  onApply: (filters: CrmSavedViewFilters) => void;
};

function errorMessage(payload: unknown, fallback: string) {
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) return fallback;
  const error = (payload as Record<string, unknown>).error;
  return typeof error === 'string' && error ? error : fallback;
}

async function responseBody(response: Response): Promise<unknown> {
  try { return await response.json(); } catch { return null; }
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value && typeof value === 'object' && !Array.isArray(value));
}

export function CrmSavedViewManager({ scope, currentFilters, presets, enabled = true, onApply }: Props) {
  const [views, setViews] = useState<CrmSavedViewRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saveFormOpen, setSaveFormOpen] = useState(false);
  const [name, setName] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [confirmingDeleteId, setConfirmingDeleteId] = useState<string | null>(null);

  useEffect(() => {
    const controller = new AbortController();
    async function loadViews() {
      setLoading(true);
      try {
        const response = await fetch(`/api/crm/saved-views?scope=${scope}`, { cache: 'no-store', signal: controller.signal });
        const payload = await responseBody(response);
        if (!response.ok) throw new Error(errorMessage(payload, 'Não foi possível carregar as visões salvas.'));
        const rawViews = isRecord(payload) && Array.isArray(payload.views) ? payload.views : [];
        const parsed = rawViews.flatMap((item) => {
          if (!isRecord(item) || item.scope !== scope || typeof item.id !== 'string' || typeof item.name !== 'string') return [];
          const filters = parseCrmSavedViewFilters(scope, item.filters);
          if (!filters) return [];
          return [{
            id: item.id,
            scope,
            name: item.name,
            filters,
            createdAt: typeof item.createdAt === 'string' ? item.createdAt : '',
            updatedAt: typeof item.updatedAt === 'string' ? item.updatedAt : ''
          } satisfies CrmSavedViewRecord];
        });
        setViews(parsed);
        setError(null);
      } catch (loadError) {
        if (controller.signal.aborted) return;
        setError(loadError instanceof Error ? loadError.message : 'Não foi possível carregar as visões salvas.');
      } finally {
        if (!controller.signal.aborted) setLoading(false);
      }
    }
    void loadViews();
    return () => controller.abort();
  }, [scope]);

  const matchingPresets = useMemo(() => presets.filter((preset) => {
    const filters = parseCrmSavedViewFilters(scope, preset.filters);
    return filters !== null;
  }), [presets, scope]);
  const activePresetId = matchingPresets.find((preset) => sameCrmSavedViewFilters(preset.filters, currentFilters))?.id;
  const activeViewId = views.find((view) => sameCrmSavedViewFilters(view.filters, currentFilters))?.id;

  async function saveCurrentView(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setSaving(true);
    setError(null);
    try {
      const response = await fetch('/api/crm/saved-views', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ scope, name, filters: currentFilters })
      });
      const payload = await responseBody(response);
      if (!response.ok || !isRecord(payload) || !isRecord(payload.view)) throw new Error(errorMessage(payload, 'Não foi possível salvar esta visão.'));
      const item = payload.view;
      const filters = parseCrmSavedViewFilters(scope, item.filters);
      if (typeof item.id !== 'string' || typeof item.name !== 'string' || !filters) throw new Error('A resposta da visão salva veio incompleta.');
      const saved: CrmSavedViewRecord = {
        id: item.id,
        scope,
        name: item.name,
        filters,
        createdAt: typeof item.createdAt === 'string' ? item.createdAt : '',
        updatedAt: typeof item.updatedAt === 'string' ? item.updatedAt : ''
      };
      setViews((previous) => [saved, ...previous]);
      setSaveFormOpen(false);
      setName('');
    } catch (saveError) {
      setError(saveError instanceof Error ? saveError.message : 'Não foi possível salvar esta visão.');
    } finally {
      setSaving(false);
    }
  }

  async function renameView(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!editingId) return;
    setSaving(true);
    setError(null);
    try {
      const response = await fetch(`/api/crm/saved-views/${encodeURIComponent(editingId)}`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ name })
      });
      const payload = await responseBody(response);
      if (!response.ok || !isRecord(payload) || !isRecord(payload.view) || typeof payload.view.name !== 'string') {
        throw new Error(errorMessage(payload, 'Não foi possível renomear esta visão.'));
      }
      const updatedName = payload.view.name;
      setViews((previous) => previous.map((view) => view.id === editingId ? { ...view, name: updatedName } : view));
      setEditingId(null);
      setName('');
    } catch (renameError) {
      setError(renameError instanceof Error ? renameError.message : 'Não foi possível renomear esta visão.');
    } finally {
      setSaving(false);
    }
  }

  async function deleteView(id: string) {
    setSaving(true);
    setError(null);
    try {
      const response = await fetch(`/api/crm/saved-views/${encodeURIComponent(id)}`, { method: 'DELETE' });
      const payload = await responseBody(response);
      if (!response.ok) throw new Error(errorMessage(payload, 'Não foi possível excluir esta visão.'));
      setViews((previous) => previous.filter((view) => view.id !== id));
      setConfirmingDeleteId(null);
    } catch (deleteError) {
      setError(deleteError instanceof Error ? deleteError.message : 'Não foi possível excluir esta visão.');
    } finally {
      setSaving(false);
    }
  }

  const chipClass = (active: boolean) => `min-h-tap desk:min-h-9 rounded-full border px-3 text-caption font-semibold transition-colors ${active ? 'border-brand-ink/50 bg-brand-soft text-brand-ink' : 'border-line text-ink-3 hover:border-line hover:text-ink'}`;

  return <section aria-label={scope === 'FUNNEL' ? 'Visões salvas do funil' : 'Visões salvas das ações'} className="grid min-w-0 gap-2 rounded-card bg-surface-1 p-3">
    <div className="flex flex-wrap items-center justify-between gap-2">
      <div>
        <h3 className="text-caption font-semibold text-ink-2">Visões rápidas</h3>
        <p className="mt-0.5 text-caption text-ink-4">{scope === 'FUNNEL' ? 'Atalhos para filtrar o funil.' : 'Atalhos para organizar suas ações.'}</p>
      </div>
      <button type="button" disabled={!enabled || saving || views.length >= 20} onClick={() => { setSaveFormOpen((open) => !open); setEditingId(null); setConfirmingDeleteId(null); setName(''); setError(null); }} className="min-h-tap desk:min-h-9 rounded-control border border-brand-ink/35 px-3 text-caption font-semibold text-brand-ink hover:bg-brand-soft disabled:cursor-not-allowed disabled:opacity-40">
        {views.length >= 20 ? 'Limite de visões atingido' : 'Salvar visão atual'}
      </button>
    </div>

    <div role="group" aria-label="Aplicar visão" className="flex min-w-0 flex-wrap items-center gap-2">
      {matchingPresets.map((preset) => <button key={preset.id} type="button" aria-pressed={activePresetId === preset.id} disabled={preset.disabled} onClick={() => onApply(preset.filters)} className={`${chipClass(activePresetId === preset.id)} disabled:cursor-not-allowed disabled:opacity-35`}>{preset.name}</button>)}
      {views.map((savedView) => <div key={savedView.id} className={`inline-flex min-w-0 items-center overflow-hidden rounded-full border ${activeViewId === savedView.id ? 'border-brand-ink/50 bg-brand-soft' : 'border-transparent bg-surface-1'}`}>
        {editingId === savedView.id ? <form onSubmit={(event) => void renameView(event)} className="flex min-w-0 items-center gap-1 p-1">
          <label className="sr-only" htmlFor={`rename-crm-view-${savedView.id}`}>Novo nome da visão</label>
          <input id={`rename-crm-view-${savedView.id}`} autoFocus maxLength={40} value={name} onChange={(event) => setName(event.target.value)} className="min-h-tap desk:min-h-9 w-32 rounded-full bg-surface-2 px-2 text-caption text-ink outline-none focus:ring-1 focus:ring-brand-ink" />
          <button type="submit" disabled={saving || !name.trim()} aria-label="Salvar novo nome" className="grid size-tap desk:size-9 place-items-center rounded-full text-brand-ink hover:bg-surface-3 disabled:opacity-40"><CheckCircleIcon size={15} aria-hidden="true" /></button>
          <button type="button" onClick={() => { setEditingId(null); setName(''); }} aria-label="Cancelar renomeação" className="grid size-tap desk:size-9 place-items-center rounded-full text-ink-3 hover:bg-surface-3"><XCircleIcon size={15} aria-hidden="true" /></button>
        </form> : confirmingDeleteId === savedView.id ? <div className="flex items-center gap-1 px-2 py-1 text-caption">
          <span className="text-ink-2">Apagar?</span>
          <button type="button" disabled={saving} onClick={() => void deleteView(savedView.id)} className="min-h-tap desk:min-h-9 rounded-full px-2 font-semibold text-danger hover:bg-danger/10 disabled:opacity-40">Sim</button>
          <button type="button" onClick={() => setConfirmingDeleteId(null)} className="min-h-tap desk:min-h-9 rounded-full px-2 text-ink-3 hover:bg-surface-3">Não</button>
        </div> : <>
          <button type="button" aria-pressed={activeViewId === savedView.id} onClick={() => onApply(savedView.filters)} className={`min-h-tap desk:min-h-9 min-w-0 rounded-l-full [overflow-wrap:anywhere] px-3 text-caption font-semibold ${activeViewId === savedView.id ? 'text-brand-ink' : 'text-ink-3 hover:text-ink'}`}>{savedView.name}</button>
          <button type="button" disabled={saving} onClick={() => { setEditingId(savedView.id); setConfirmingDeleteId(null); setName(savedView.name); setSaveFormOpen(false); setError(null); }} aria-label={`Renomear visão ${savedView.name}`} title="Renomear visão" className="grid size-tap desk:size-9 shrink-0 place-items-center text-ink-4 hover:bg-surface-3 hover:text-ink disabled:opacity-40"><PencilSimpleIcon size={13} aria-hidden="true" /></button>
          <button type="button" disabled={saving} onClick={() => { setConfirmingDeleteId(savedView.id); setEditingId(null); setSaveFormOpen(false); setError(null); }} aria-label={`Excluir visão ${savedView.name}`} title="Excluir visão" className="grid size-tap desk:size-9 shrink-0 place-items-center rounded-r-full text-ink-4 hover:bg-danger/10 hover:text-danger disabled:opacity-40"><TrashIcon size={13} aria-hidden="true" /></button>
        </>}
      </div>)}
      {loading ? <span className="text-caption text-ink-4">Carregando visões salvas…</span> : null}
      {!loading && !matchingPresets.length && !views.length ? <span className="text-caption text-ink-4">Nenhuma visão personalizada ainda.</span> : null}
    </div>

    {saveFormOpen ? <form onSubmit={(event) => void saveCurrentView(event)} className="flex flex-wrap items-end gap-2 rounded-control border border-line bg-surface-2 p-2.5">
      <label className="grid min-w-0 flex-1 gap-1 text-caption font-medium text-ink-3">
        Nome da visão
        <input autoFocus maxLength={40} value={name} onChange={(event) => setName(event.target.value)} placeholder="Ex.: Prioridade da semana" className="min-h-tap desk:min-h-9 min-w-0 rounded-control border border-line bg-surface-2 px-3 text-body text-ink outline-none placeholder:text-ink-4 focus:border-brand-ink/60" />
      </label>
      <button type="submit" disabled={saving || !name.trim()} className="min-h-tap desk:min-h-9 rounded-control bg-brand px-3 text-caption font-semibold text-on-brand disabled:cursor-not-allowed disabled:opacity-45">{saving ? 'Salvando…' : 'Salvar'}</button>
      <button type="button" onClick={() => { setSaveFormOpen(false); setName(''); setError(null); }} className="min-h-tap desk:min-h-9 rounded-control px-3 text-caption font-semibold text-ink-3 hover:bg-surface-3 hover:text-ink">Cancelar</button>
    </form> : null}
    {error ? <p role="alert" className="text-caption text-danger">{error}</p> : null}
  </section>;
}
