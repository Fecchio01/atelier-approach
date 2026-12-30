'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';

import { displayCompanyName } from '@/lib/display-name';
import { searchCrmLeads } from '@/lib/crm-search';
import { AddClientDialog } from './add-client-dialog';
import { Button, EmptyState, Field } from './ui';
import type { CrmLead } from './kanban-board';

const money = (value: number) => new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' }).format(value);
const date = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'medium' });

/** Won deals live here instead of taking a column of the funnel. */
export function ActiveClients({ clients, expected = 0, onOpen, query, onQuery: setQuery }: { clients: CrmLead[]; expected?: number; onOpen: (id: string) => void; query: string; onQuery: (query: string) => void }) {
  const router = useRouter();
  const [adding, setAdding] = useState(false);
  const [notice, setNotice] = useState('');
  // Clients the company said it has but has not filled in yet.
  const missing = Math.max(0, expected - clients.length);
  const shown = searchCrmLeads(clients, query).slice().sort((a, b) => (b.wonAt ?? '').localeCompare(a.wonAt ?? ''));
  const totals = [
    { label: 'Clientes ativos', value: String(clients.length) },
    { label: 'Mensalidade (MRR) dos clientes', value: money(clients.reduce((sum, lead) => sum + Number(lead.mrr ?? 0), 0)) },
    { label: 'Total vendido', value: money(clients.reduce((sum, lead) => sum + Number(lead.saleValue ?? 0), 0)) }
  ];

  return <section aria-label="Clientes ativos" className="space-y-4">
    <dl className="grid gap-x-6 gap-y-3 rounded-card bg-surface-1 p-4 shadow-raised sm:grid-cols-3">
      {totals.map(({ label, value }) => <div key={label}>
        <dt className="text-caption text-ink-3">{label}</dt>
        <dd className="mt-1 text-title font-semibold tabular-nums text-ink">{value}</dd>
      </div>)}
    </dl>
    <div className="flex flex-wrap items-center justify-between gap-3">
      <p className="text-body text-ink-3">{missing ? `Você informou ${expected} clientes e cadastrou ${clients.length}. Faltam ${missing}.` : 'Cadastre aqui os clientes que você já tem.'}</p>
      <Button variant="primary" onClick={() => { setNotice(''); setAdding(true); }}>Adicionar cliente</Button>
    </div>
    {notice ? <p role="status" className="text-body text-success">{notice}</p> : null}
    {clients.length ? <Field label="Buscar clientes" type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Nome, telefone, WhatsApp, site ou endereço" className="sm:max-w-md" /> : null}
    {shown.length || (missing && !query) ? <ul className="grid gap-2 md:grid-cols-2 xl:grid-cols-3">
      {shown.map((lead) => <li key={lead.id}>
        <button type="button" data-lead-id={lead.id} aria-label={`Abrir detalhes de ${displayCompanyName(lead.name)}`} onClick={() => onOpen(lead.id)} className="grid h-full w-full content-start gap-2 rounded-card bg-surface-1 p-4 text-left shadow-raised hover:bg-surface-2">
          <span className="break-words text-body font-semibold text-ink">{displayCompanyName(lead.name)}</span>
          <span className="flex flex-wrap gap-x-4 gap-y-1 text-caption tabular-nums text-ink-2">
            <span>Venda {money(Number(lead.saleValue ?? 0))}</span>
            <span className="text-brand-ink">Mensalidade {money(Number(lead.mrr ?? 0))}</span>
          </span>
          <span className="text-caption text-ink-4">{lead.wonAt ? `Cliente desde ${date.format(new Date(lead.wonAt))}` : 'Data do fechamento não registrada'}</span>
        </button>
      </li>)}
      {!query && Array.from({ length: Math.min(missing, 12) }, (_, index) => <li key={`missing-${index}`}>
        <button type="button" onClick={() => { setNotice(''); setAdding(true); }} className="grid h-full min-h-28 w-full place-content-center rounded-card border border-dashed border-line p-4 text-center text-body text-ink-3 hover:bg-surface-1 hover:text-ink">
          Cliente {clients.length + index + 1}<span className="mt-1 text-caption">Preencher dados</span>
        </button>
      </li>)}
    </ul> : <EmptyState title={clients.length ? 'Nenhum cliente encontrado' : 'Nenhum cliente ainda'} description={clients.length ? 'Tente outro nome ou telefone.' : 'Quando você registrar uma venda na empresa, ela aparece aqui.'} />}
    {adding ? <AddClientDialog onClose={() => setAdding(false)} onSaved={(name) => { setAdding(false); setNotice(`${name} foi adicionado.`); router.refresh(); }} /> : null}
  </section>;
}
