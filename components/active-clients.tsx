'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';

import { displayCompanyName } from '@/lib/display-name';
import { searchCrmLeads } from '@/lib/crm-search';
import { AddClientDialog } from './add-client-dialog';
import type { CrmLead } from './kanban-board';

const money = (value: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value);
const date = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'medium' });

/** Won deals live here instead of taking a column of the funnel. */
export function ActiveClients({ clients, expected = 0, onOpen }: { clients: CrmLead[]; expected?: number; onOpen: (id: string) => void }) {
  const router = useRouter();
  const [query, setQuery] = useState('');
  const [adding, setAdding] = useState(false);
  const [notice, setNotice] = useState('');
  // Clients the company said it has but has not filled in yet.
  const missing = Math.max(0, expected - clients.length);
  const shown = searchCrmLeads(clients, query).slice().sort((a, b) => (b.wonAt ?? '').localeCompare(a.wonAt ?? ''));
  const totals = [
    { label: 'Clientes ativos', value: String(clients.length) },
    { label: 'MRR dos clientes', value: money(clients.reduce((sum, lead) => sum + Number(lead.mrr ?? 0), 0)) },
    { label: 'Total vendido', value: money(clients.reduce((sum, lead) => sum + Number(lead.saleValue ?? 0), 0)) }
  ];

  return <section aria-label="Clientes ativos">
    <dl className="grid gap-3 sm:grid-cols-3">
      {totals.map(({ label, value }) => <div key={label} className="rounded-xl border border-white/[0.08] bg-[#151b20] p-4">
        <dt className="text-xs text-white/50">{label}</dt>
        <dd className="mt-2 text-2xl font-semibold tabular-nums">{value}</dd>
      </div>)}
    </dl>
    <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
      <p className="text-sm text-white/55">{missing ? `Você informou ${expected} clientes e cadastrou ${clients.length}. Faltam ${missing}.` : 'Cadastre aqui os clientes que você já tem.'}</p>
      <button type="button" onClick={() => { setNotice(''); setAdding(true); }} className="min-h-11 rounded-lg bg-[var(--atelier-green)] px-4 text-sm font-semibold text-black">Adicionar cliente</button>
    </div>
    {notice ? <p role="status" className="mt-3 text-sm text-[var(--atelier-green)]">{notice}</p> : null}
    {clients.length ? <label className="mt-4 grid w-full gap-1.5 text-xs font-medium text-white/55 sm:max-w-md">
      Buscar clientes
      <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Nome, telefone, WhatsApp, site ou endereço" className="min-h-11 w-full rounded-lg border border-white/[0.12] bg-[#151b20] px-3 text-sm text-white outline-none placeholder:text-white/30 focus:border-[var(--atelier-green)]/60" />
    </label> : null}
    {shown.length || (missing && !query) ? <ul className="mt-4 grid gap-3 md:grid-cols-2 xl:grid-cols-3">
      {shown.map((lead) => <li key={lead.id}>
        <button type="button" data-lead-id={lead.id} aria-label={`Abrir detalhes de ${displayCompanyName(lead.name)}`} onClick={() => onOpen(lead.id)} className="grid h-full w-full content-start gap-3 rounded-xl border border-white/[0.08] bg-[#151b20] p-4 text-left hover:border-[var(--atelier-green)]/40 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--atelier-green)]">
          <span className="line-clamp-2 break-words text-sm font-semibold text-white/90">{displayCompanyName(lead.name)}</span>
          <span className="flex flex-wrap gap-x-4 gap-y-1 text-xs tabular-nums text-white/60">
            <span>Venda {money(Number(lead.saleValue ?? 0))}</span>
            <span className="text-[var(--atelier-green)]">MRR {money(Number(lead.mrr ?? 0))}</span>
          </span>
          <span className="text-[11px] text-white/40">{lead.wonAt ? `Cliente desde ${date.format(new Date(lead.wonAt))}` : 'Data do fechamento não registrada'}</span>
        </button>
      </li>)}
      {!query && Array.from({ length: Math.min(missing, 12) }, (_, index) => <li key={`missing-${index}`}>
        <button type="button" onClick={() => { setNotice(''); setAdding(true); }} className="grid h-full min-h-[7rem] w-full place-content-center rounded-xl border border-dashed border-white/15 p-4 text-center text-sm text-white/45 hover:border-[var(--atelier-green)]/50 hover:text-white">
          Cliente {clients.length + index + 1}<span className="mt-1 text-xs">Preencher dados</span>
        </button>
      </li>)}
    </ul> : <p className="mt-4 rounded-xl border border-dashed border-white/[0.1] px-4 py-10 text-center text-sm text-white/45">{clients.length ? 'Nenhum cliente encontrado.' : 'Nenhum cliente ainda. Quando você registrar uma venda na empresa, ela aparece aqui.'}</p>}
    {adding ? <AddClientDialog onClose={() => setAdding(false)} onSaved={(name) => { setAdding(false); setNotice(`${name} foi adicionado.`); router.refresh(); }} /> : null}
  </section>;
}
