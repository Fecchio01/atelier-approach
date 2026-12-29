'use client';

import { useCallback, useEffect, useState, type FormEvent } from 'react';
import { CheckIcon, CircleNotchIcon, FilePdfIcon } from '@phosphor-icons/react';
import type { CommercialServiceOption } from '@/lib/commercial-ui';
import { parseCrmTaskLocalDateTime } from '@/lib/crm-task-datetime';
import { Button, buttonClass, fieldClass } from './ui';

type ProposalVersion = {
  id: string; version: number; status: string; saleValue: string; mrr: string; notes: string | null; validUntil: string | null;
  lineItems: Array<{ id: string; serviceName: string; description: string; price: string; billingType: string }>;
};
const labels: Record<string, string> = { DRAFT: 'Rascunho', APPROVED: 'Aprovada internamente', SENT: 'Enviada', ACCEPTED: 'Aceita', REJECTED: 'Rejeitada', EXPIRED: 'Expirada' };
const currency = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

export function LeadProposalsPanel({ leadId, services }: { leadId: string; services: CommercialServiceOption[] }) {
  const [versions, setVersions] = useState<ProposalVersion[]>([]);
  const [selectedIds, setSelectedIds] = useState<string[]>([]);
  const [notes, setNotes] = useState('');
  const [validUntil, setValidUntil] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const load = useCallback(async () => {
    try {
      const response = await fetch(`/api/leads/${encodeURIComponent(leadId)}/proposals`, { cache: 'no-store' });
      if (response.ok) setVersions((await response.json() as { versions: ProposalVersion[] }).versions);
    } catch { setNotice('Não foi possível carregar as propostas.'); }
  }, [leadId]);
  useEffect(() => { void load(); }, [load]);

  async function createVersion(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setBusy(true); setNotice('');
    try {
      const response = await fetch(`/api/leads/${encodeURIComponent(leadId)}/proposals`, {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ serviceIds: selectedIds, notes, validUntil: validUntil ? parseCrmTaskLocalDateTime(`${validUntil}T23:59`)?.toISOString() ?? null : null })
      });
      const data = await response.json() as { error?: string };
      if (!response.ok) throw new Error(data.error ?? 'Não foi possível criar a proposta.');
      setSelectedIds([]); setNotes(''); setNotice('Nova versão salva como rascunho. A etapa do funil não foi alterada.'); await load();
    } catch (error) { setNotice(error instanceof Error ? error.message : 'Falha ao criar a proposta.'); }
    finally { setBusy(false); }
  }

  async function approve(versionId: string) {
    setBusy(true); setNotice('');
    try {
      const response = await fetch(`/api/leads/${encodeURIComponent(leadId)}/proposals/${encodeURIComponent(versionId)}/approve`, { method: 'POST' });
      const data = await response.json() as { error?: string };
      if (!response.ok) throw new Error(data.error ?? 'Não foi possível aprovar a versão.');
      setNotice('Versão aprovada para uso. Ela ainda não foi enviada.'); await load();
    } catch (error) { setNotice(error instanceof Error ? error.message : 'Falha ao aprovar.'); }
    finally { setBusy(false); }
  }

  return <section className="grid min-w-0 gap-section">
    <div className="px-4"><h3 className="text-headline font-semibold text-ink">Propostas versionadas</h3><p className="mt-1 text-body text-ink-3">Valores e serviços ficam congelados por versão. Criar ou baixar PDF não altera o funil nem registra envio.</p></div>
    {notice && <p role="status" className="rounded-card bg-brand-soft px-4 py-3 text-body text-ink">{notice}</p>}
    <form onSubmit={createVersion} className="grid min-w-0 gap-3 rounded-card bg-surface-1 p-4">
      <p className="text-body font-semibold text-ink">Nova versão</p>
      {!services.length ? <p className="text-body text-warning">Cadastre ao menos um serviço com preço no catálogo para criar uma proposta. O sistema não inventa ofertas nem valores.</p> : <fieldset disabled={busy} className="min-w-0">
        <legend className="text-caption text-ink-3">Serviços ativos do catálogo</legend>
        {services.map((service) => <label key={service.id} className="flex min-h-tap items-center gap-3 border-t border-line py-2 text-body text-ink first-of-type:border-t-0">
          <input type="checkbox" className="size-5 shrink-0 accent-brand" checked={selectedIds.includes(service.id)} onChange={(event) => setSelectedIds((items) => event.target.checked ? [...items, service.id] : items.filter((id) => id !== service.id))} />
          <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{service.name}</span><span className="shrink-0 text-ink-3">{currency.format(Number(service.price))}{service.billingType === 'MONTHLY' ? '/mês' : ''}</span>
        </label>)}
      </fieldset>}
      <label className="grid min-w-0 gap-1.5 text-caption font-medium text-ink-3">Validade (opcional)<input type="date" value={validUntil} onChange={(event) => setValidUntil(event.target.value)} className={fieldClass} /></label>
      <label className="grid min-w-0 gap-1.5 text-caption font-medium text-ink-3">Condições e observações<textarea maxLength={3000} rows={3} value={notes} onChange={(event) => setNotes(event.target.value)} className={`${fieldClass} py-2`} /></label>
      <Button type="submit" variant="primary" disabled={busy || !services.length || !selectedIds.length}>{busy ? <CircleNotchIcon aria-hidden="true" className="animate-spin motion-reduce:animate-none" /> : null} Criar rascunho</Button>
    </form>
    <ul className="grid gap-3">
      {versions.map((version) => <li key={version.id} className="grid min-w-0 gap-2 rounded-card bg-surface-1 p-4">
        <div className="flex flex-wrap items-center justify-between gap-2"><p className="text-body font-semibold text-ink">Versão {version.version}</p><span className="rounded-full bg-surface-3 px-2.5 py-1 text-caption text-ink-2">{labels[version.status] ?? version.status}</span></div>
        <ul>{version.lineItems.map((item) => <li key={item.id} className="flex justify-between gap-3 text-body text-ink"><span className="min-w-0 [overflow-wrap:anywhere]">{item.serviceName}</span><span className="shrink-0 text-ink-3">{currency.format(Number(item.price))}{item.billingType === 'MONTHLY' ? '/mês' : ''}</span></li>)}</ul>
        <p className="text-body text-ink-2">Venda: {currency.format(Number(version.saleValue))} · MRR: {currency.format(Number(version.mrr))}</p>
        {version.notes && <p className="whitespace-pre-wrap text-body text-ink-3 [overflow-wrap:anywhere]">{version.notes}</p>}
        <div className="flex flex-wrap gap-2"><a href={`/api/leads/${encodeURIComponent(leadId)}/proposals/${encodeURIComponent(version.id)}/pdf`} className={buttonClass('secondary')}><FilePdfIcon size={18} aria-hidden="true" /> Baixar PDF privado</a>
          {version.status === 'DRAFT' && <Button variant="quiet" disabled={busy} onClick={() => void approve(version.id)}><CheckIcon size={18} aria-hidden="true" /> Aprovar versão</Button>}
        </div>
      </li>)}
      {!versions.length && <li className="px-4 py-4 text-center text-body text-ink-3">Nenhuma proposta criada para esta empresa.</li>}
    </ul>
  </section>;
}
