'use client';

import { useEffect, useRef, useState, type FormEvent } from 'react';

import { phoneToWhatsAppHref } from '../lib/contact-links';
import type { ExternalBusiness } from '@/lib/osm';
import { parseMoney } from '@/lib/company-fields';
import { REGIONS } from '@/lib/regions';

const field = 'mt-1 block min-h-11 w-full min-w-0 rounded-lg border border-white/15 bg-[#11171c] px-3 text-sm text-white outline-none placeholder:text-white/25 focus:border-[var(--atelier-green)]';
const empty = { name: '', phone: '', whatsapp: '', instagram: '', website: '', address: '', saleValue: '', mrr: '', since: '' };

/** Adds an existing client by typing it in, or by picking the company found by the research. */
export function AddClientDialog({ onClose, onSaved }: { onClose: () => void; onSaved: (name: string) => void }) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [mode, setMode] = useState<'type' | 'search'>('type');
  const [form, setForm] = useState(empty);
  const [picked, setPicked] = useState<ExternalBusiness | null>(null);
  const [results, setResults] = useState<ExternalBusiness[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => { dialogRef.current?.showModal(); }, []);
  const set = (key: keyof typeof empty) => (event: { target: { value: string } }) => { setError(''); setForm((current) => ({ ...current, [key]: event.target.value })); };

  async function search(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = new FormData(event.currentTarget);
    const businessName = String(data.get('businessName') ?? '').trim();
    const region = String(data.get('region') ?? '');
    if (!businessName || !region) return setError('Informe o nome da empresa e o estado.');
    setBusy(true); setError(''); setResults(null);
    try {
      const params = new URLSearchParams({ niche: '', businessName, country: 'BR', region, city: String(data.get('city') ?? '').trim(), includeWorked: 'true', national: 'false' });
      type Batch = { businesses?: ExternalBusiness[]; searchId?: string; hasMore?: boolean; error?: string };
      const load = async (query: URLSearchParams) => {
        const response = await fetch(`/api/search?${query}`);
        const batch = await response.json() as Batch;
        if (!response.ok || !batch.businesses) throw new Error(batch.error);
        return batch;
      };
      let batch = await load(params);
      // The name may only show up further from the city centre.
      for (let round = 0; round < 3 && !batch.businesses!.length && batch.hasMore && batch.searchId; round += 1) {
        batch = await load(new URLSearchParams({ searchId: batch.searchId }));
      }
      setResults(batch.businesses!.slice(0, 20));
    } catch (failure) {
      setError(failure instanceof Error && failure.message ? failure.message : 'A pesquisa não respondeu. Tente de novo ou digite os dados.');
    } finally {
      setBusy(false);
    }
  }

  function pick(business: ExternalBusiness) {
    setPicked(business);
    setForm((current) => ({
      ...current, name: business.name, phone: business.phone ?? '', // Without a published WhatsApp the phone is copied, unless the site offers numbers to choose from.
      whatsapp: business.whatsapp ?? (business.siteWhatsapps?.length ? '' : business.phone ?? ''),
      instagram: business.instagram ?? '', website: business.website ?? '', address: business.address ?? ''
    }));
    setMode('type');
    setError('');
  }

  async function save(event: FormEvent) {
    event.preventDefault();
    if (form.name.trim().length < 2) return setError('Escreva o nome do cliente.');
    setBusy(true); setError('');
    const response = await fetch('/api/clients', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...form, saleValue: parseMoney(form.saleValue), mrr: parseMoney(form.mrr), since: form.since || null,
        ...(picked ? { osmId: picked.osmId, category: picked.category ?? '', latitude: picked.latitude ?? null, longitude: picked.longitude ?? null } : {})
      })
    }).catch(() => null);
    const payload = await response?.json().catch(() => null) as { error?: string } | null;
    setBusy(false);
    if (!response?.ok) return setError(payload?.error ?? 'Não consegui salvar agora. Tente de novo.');
    onSaved(form.name.trim());
  }

  const tab = (value: 'type' | 'search', label: string) => <button type="button" aria-pressed={mode === value} onClick={() => { setMode(value); setError(''); }} className={`min-h-10 rounded-lg border px-3 text-sm font-medium ${mode === value ? 'border-[var(--atelier-green)] text-[var(--atelier-green)]' : 'border-white/15 text-white/60'}`}>{label}</button>;

  return <dialog ref={dialogRef} aria-labelledby="add-client-title" onCancel={(event) => { event.preventDefault(); onClose(); }} className="m-auto w-[min(36rem,calc(100vw-2rem))] rounded-2xl border border-white/15 bg-[#151c20] p-5 text-white backdrop:bg-[#030506]/80">
    <div className="flex items-center justify-between gap-3">
      <h3 id="add-client-title" className="text-lg font-semibold">Adicionar cliente</h3>
      <button type="button" onClick={onClose} className="min-h-10 rounded-lg px-3 text-sm text-white/55 hover:text-white">Fechar</button>
    </div>
    <div className="mt-3 flex flex-wrap gap-2">{tab('type', 'Digitar os dados')}{tab('search', 'Procurar na pesquisa')}</div>

    <div hidden={mode !== 'search'}>
      <form onSubmit={(event) => void search(event)} className="mt-4 grid gap-3 sm:grid-cols-2">
        <label className="text-xs text-white/55 sm:col-span-2">Nome da empresa<input name="businessName" className={field} maxLength={120} autoFocus /></label>
        <label className="text-xs text-white/55">Estado<select name="region" className={field} defaultValue=""><option value="">Escolha</option>{REGIONS.map(({ value, label }) => <option key={value} value={value}>{label}</option>)}</select></label>
        <label className="text-xs text-white/55">Cidade (opcional)<input name="city" className={field} /></label>
        <button type="submit" disabled={busy} className="min-h-11 rounded-lg bg-[var(--atelier-green)] px-4 text-sm font-semibold text-black disabled:opacity-60 sm:col-span-2">{busy ? 'Procurando… pode levar até 1 minuto' : 'Procurar'}</button>
      </form>
      {results ? results.length ? <ul className="mt-3 grid max-h-64 gap-2 overflow-y-auto">
        {results.map((business) => <li key={business.osmId}><button type="button" onClick={() => pick(business)} className="w-full rounded-lg border border-white/10 p-3 text-left hover:border-[var(--atelier-green)]/50">
          <span className="block break-words text-sm font-semibold">{business.name}</span>
          <span className="mt-1 block break-words text-xs text-white/45">{business.address || 'Sem endereço publicado'}</span>
          <span className="mt-1 block break-words text-xs text-white/45">{[business.category || 'Nicho não informado', business.phone || 'Sem telefone', business.whatsapp || phoneToWhatsAppHref(business.phone) ? 'WhatsApp' : business.siteWhatsapps?.length ? 'WhatsApp no site' : business.phone ? 'WhatsApp a confirmar' : 'Sem WhatsApp'].join(' · ')}</span>
        </button></li>)}
      </ul> : <p className="mt-3 text-sm text-white/50">Nada encontrado. Você pode digitar os dados.</p> : null}
    </div>
    <div hidden={mode !== 'type'}><form onSubmit={(event) => void save(event)} noValidate className="mt-4 grid gap-3 sm:grid-cols-2">
      <label className="text-xs text-white/55 sm:col-span-2">Nome<input className={field} value={form.name} onChange={set('name')} maxLength={160} /></label>
      <label className="text-xs text-white/55">WhatsApp<input inputMode="tel" className={field} value={form.whatsapp} onChange={set('whatsapp')} /></label>
      {picked && !picked.whatsapp && picked.phone && form.whatsapp === picked.phone && !phoneToWhatsAppHref(picked.phone) ? <p className="order-last text-xs text-amber-200/80 sm:col-span-2">O WhatsApp foi copiado do telefone, que é fixo. Confira se ele atende no WhatsApp.</p> : null}
      {picked?.sharedSite ? <p className="order-last text-xs text-amber-200/80 sm:col-span-2">Site e Instagram vieram de outra unidade com o mesmo nome. Confira se são desta.</p> : null}
      {picked?.siteWhatsapps?.length ? <div className="order-last text-xs text-white/55 sm:col-span-2">WhatsApp publicado no site. Escolha o desta unidade:
        <div className="mt-1 flex flex-wrap gap-2">{picked.siteWhatsapps.map(({ label, href }) => { const number = `+${new URL(href).pathname.slice(1)}`; return <button type="button" key={href} onClick={() => setForm((current) => ({ ...current, whatsapp: number }))} className="min-h-10 rounded-lg border border-white/15 px-3 text-white/80 hover:border-[var(--atelier-green)]">{label ? `${label}: ` : ''}{number}</button>; })}</div>
      </div> : null}
      <label className="text-xs text-white/55">Telefone<input inputMode="tel" className={field} value={form.phone} onChange={set('phone')} /></label>
      <label className="text-xs text-white/55">Instagram<input className={field} value={form.instagram} onChange={set('instagram')} /></label>
      <label className="text-xs text-white/55">Site<input className={field} value={form.website} onChange={set('website')} /></label>
      <label className="text-xs text-white/55 sm:col-span-2">Endereço<input className={field} value={form.address} onChange={set('address')} /></label>
      <label className="text-xs text-white/55">Valor da venda (R$)<input inputMode="decimal" className={field} value={form.saleValue} onChange={set('saleValue')} placeholder="Opcional" /></label>
      <label className="text-xs text-white/55">Mensalidade / MRR (R$)<input inputMode="decimal" className={field} value={form.mrr} onChange={set('mrr')} placeholder="Opcional" /></label>
      <label className="text-xs text-white/55 sm:col-span-2">Cliente desde<input type="date" className={field} value={form.since} onChange={set('since')} /><span className="mt-1 block text-white/40">Opcional. Uma data dentro da semana ou do ciclo atual conta como venda desse período.</span></label>
      <button type="submit" disabled={busy} className="min-h-11 rounded-lg bg-[var(--atelier-green)] px-4 text-sm font-semibold text-black disabled:opacity-60 sm:col-span-2">{busy ? 'Salvando…' : 'Salvar cliente'}</button>
    </form></div>
    {error ? <p role="alert" className="mt-3 text-sm text-red-300">{error}</p> : null}
  </dialog>;
}
