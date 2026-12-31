'use client';

import { useCallback, useEffect, useRef, useState, type FormEvent } from 'react';
import { useRouter } from 'next/navigation';
import { CheckIcon, FilePdfIcon, PencilSimpleIcon, PlusIcon } from '@phosphor-icons/react';

import type { CommercialServiceOption } from '@/lib/commercial-ui';
import { parseCrmTaskLocalDateTime } from '@/lib/crm-task-datetime';
import type { ProposalDocument } from '@/lib/proposals/document';
import { day, limits, money, statusLabels, toCents, totalsOf } from '@/lib/proposals/input';
import type { ProposalLinkView } from '@/lib/proposals/link';
import { ProposalLinkControls, type ProposalContact } from './proposal-link-controls';
import { ProposalSheet } from './proposal-sheet';
import { Button, buttonClass, EmptyState, Field, fieldClass, Spinner, TextArea } from './ui';

type Line = { id: string; serviceId: string | null; serviceName: string; price: string; catalogPrice: string | null; billingType: string; quantity: number };
type Version = {
  id: string; version: number; status: string; saleValue: string; mrr: string; notes: string | null; validUntil: string | null;
  deliveryTime: string | null; createdAt: string; lineItems: Line[];
  link?: ProposalLinkView | null;
};
type Choice = { quantity: string; price: string };
type Draft = { choices: Record<string, Choice>; deliveryTime: string; validUntil: string; notes: string; missing: string[] };

const emptyDraft: Draft = { choices: {}, deliveryTime: '', validUntil: '', notes: '', missing: [] };
const cents = (value: string) => Math.round(Number(value) * 100);
/** "3.500,00": the way the person types it back. */
const priceText = (value: string | number) => Number(value).toLocaleString('pt-BR', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
/** The day in São Paulo, as a date field wants it. */
const dateField = (value: string) => new Intl.DateTimeFormat('en-CA', { timeZone: 'America/Sao_Paulo' }).format(new Date(value));

function lineTotal(choice: Choice) {
  const unit = toCents(choice.price);
  const quantity = Number(choice.quantity);
  return unit === null || !Number.isInteger(quantity) || quantity < 1 || quantity > limits.quantity ? null : unit * quantity;
}

export function LeadProposalsPanel({ leadId, services, contact, closed = false, startRequested = false, onStarted }: {
  leadId: string;
  /** Who a link is sent to. */
  contact?: { name: string; whatsapp: string | null };
  services: CommercialServiceOption[];
  /** Won or discarded: old versions stay, new ones are refused by the server. */
  closed?: boolean;
  /** "Fazer proposta" was pressed outside this section. */
  startRequested?: boolean;
  onStarted?: () => void;
}) {
  const router = useRouter();
  const [versions, setVersions] = useState<Version[] | null>(null);
  const [step, setStep] = useState<'list' | 'form' | 'preview'>('list');
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const [preview, setPreview] = useState<ProposalDocument | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [seller, setSeller] = useState({ companyName: '', hasWhatsapp: true });
  const top = useRef<HTMLElement>(null);
  const base = `/api/leads/${encodeURIComponent(leadId)}/proposals`;

  const load = useCallback(async () => {
    try {
      const response = await fetch(base, { cache: 'no-store' });
      if (!response.ok) throw new Error();
      const data = await response.json() as { versions: Version[]; companyName?: string; hasWhatsapp?: boolean };
      setSeller({ companyName: data.companyName ?? '', hasWhatsapp: data.hasWhatsapp ?? true });
      setVersions(data.versions);
    } catch { setError('Não foi possível carregar as propostas.'); }
  }, [base]);
  useEffect(() => { void load(); }, [load]);

  // Each step starts at its top, under the section tabs, and is announced.
  const moved = useRef(false);
  useEffect(() => {
    if (step === 'list' && !moved.current) return;
    moved.current = true;
    top.current?.focus({ preventScroll: true });
    top.current?.scrollIntoView?.({ block: 'start' });
  }, [step]);

  function startNew() {
    setDraft(emptyDraft);
    setError(''); setNotice('');
    setStep('form');
  }

  useEffect(() => {
    if (!startRequested) return;
    if (!closed) startNew();
    onStarted?.();
    // Only the request matters; the callbacks are new on every render.
  }, [startRequested]);

  /** A new version that starts from this one; this one stays as it is. */
  function edit(version: Version) {
    const choices: Record<string, Choice> = {};
    const missing: string[] = [];
    for (const line of version.lineItems) {
      if (services.some((service) => service.id === line.serviceId)) choices[line.serviceId!] = { quantity: String(line.quantity), price: priceText(line.price) };
      else missing.push(line.serviceName);
    }
    const stillValid = version.validUntil && new Date(version.validUntil) > new Date();
    setDraft({ choices, missing, notes: version.notes ?? '', deliveryTime: version.deliveryTime ?? '', validUntil: stillValid ? dateField(version.validUntil!) : '' });
    setError(''); setNotice('');
    setStep('form');
  }

  const choose = (id: string, change: Partial<Choice> | null) => setDraft((current) => {
    const choices = { ...current.choices };
    if (!change) delete choices[id];
    else choices[id] = { ...(choices[id] ?? { quantity: '1', price: priceText(services.find((service) => service.id === id)!.price) }), ...change };
    return { ...current, choices };
  });

  const chosen = services.filter((service) => draft.choices[service.id]);
  const lines = chosen.map((service) => ({ billingType: service.billingType, totalCents: lineTotal(draft.choices[service.id]) }));
  const readable = lines.every((line) => line.totalCents !== null);
  const totals = totalsOf(lines.map((line) => ({ ...line, totalCents: line.totalCents ?? 0 })));

  const request = (extra: { preview?: boolean }) => ({
    items: chosen.map((service) => ({ serviceId: service.id, quantity: Number(draft.choices[service.id].quantity), price: draft.choices[service.id].price })),
    notes: draft.notes,
    deliveryTime: draft.deliveryTime,
    validUntil: draft.validUntil ? parseCrmTaskLocalDateTime(`${draft.validUntil}T23:59`)?.toISOString() ?? null : null,
    ...(versions ? { baseVersion: versions.reduce((highest, version) => Math.max(highest, version.version), 0) } : {}),
    ...extra
  });

  async function post<T>(url: string, body?: unknown): Promise<T | null> {
    setBusy(true); setError('');
    try {
      const response = await fetch(url, { method: 'POST', headers: body ? { 'content-type': 'application/json' } : {}, body: body ? JSON.stringify(body) : undefined });
      const data = await response.json() as T & { error?: string };
      if (!response.ok) throw new Error(data.error ?? 'Não foi possível concluir. Tente de novo.');
      return data;
    } catch (failure) {
      setError(failure instanceof Error && !(failure instanceof TypeError) ? failure.message : 'Sem conexão. Tente de novo.');
      return null;
    } finally { setBusy(false); }
  }

  async function showPreview(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!chosen.length) return setError('Escolha ao menos um serviço.');
    if (!readable) return setError(`Confira quantidades (1 a ${limits.quantity}) e preços, como 1.500,00.`);
    const data = await post<{ document: ProposalDocument }>(base, request({ preview: true }));
    if (!data) return;
    setPreview(data.document);
    setStep('preview');
  }

  async function save() {
    const data = await post<{ version: Version }>(base, request({}));
    // A refusal may mean someone else saved meanwhile: show what is there now.
    await load();
    if (!data) return;
    setStep('list');
    setNotice(`Versão ${data.version.version} salva como rascunho. Quando estiver certa, marque como pronta.`);
    // The funnel card shows the value of the newest proposal.
    router.refresh();
  }

  const receiver: ProposalContact = { leadId, name: contact?.name ?? '', whatsapp: contact?.whatsapp ?? null, closed };
  const isReady = (version: Version) => version.status === 'APPROVED' || version.status === 'SENT';

  async function approve(version: Version) {
    setNotice('');
    if (!await post(`${base}/${encodeURIComponent(version.id)}/approve`)) return;
    setNotice(`Versão ${version.version} pronta. Crie o link ou baixe o PDF para enviar ao cliente.`);
    await load();
  }

  const alert = error ? <p role="alert" className="rounded-card bg-danger/10 px-4 py-3 text-body text-danger">{error}</p> : null;

  if (step === 'preview' && preview) return <section ref={top} tabIndex={-1} aria-label="Prévia" className="grid min-w-0 scroll-mt-20 gap-3 focus:outline-none">
    <p className="px-4 text-caption text-ink-3">Confira antes de salvar.</p>
    <ProposalSheet proposal={preview} />
    {alert}
    <div className="grid grid-cols-2 gap-2">
      <Button disabled={busy} onClick={() => { setError(''); setStep('form'); }}>Voltar e ajustar</Button>
      <Button variant="primary" disabled={busy} onClick={() => void save()}>{busy ? <Spinner label="Salvando…" /> : 'Salvar proposta'}</Button>
    </div>
  </section>;

  if (step === 'form') return <section ref={top} tabIndex={-1} aria-label="Fazer proposta" className="min-w-0 scroll-mt-20 focus:outline-none">
    <form noValidate onSubmit={(event) => void showPreview(event)} className="grid min-w-0 gap-4">
      {!services.length ? <p className="rounded-card bg-surface-1 p-4 text-body text-warning">Cadastre ao menos um serviço com preço em Configurações para fazer uma proposta.</p> : <fieldset disabled={busy} className="min-w-0">
        <legend className="px-4 pb-2 text-caption font-semibold text-ink-3">Serviços</legend>
        <ul className="rounded-card bg-surface-1 px-4">{services.map((service) => {
          const choice = draft.choices[service.id];
          const changed = choice && toCents(choice.price) !== cents(service.price);
          const monthly = service.billingType === 'MONTHLY' ? ' por mês' : '';
          return <li key={service.id} className="border-t border-line py-2 first:border-t-0">
            <label className="flex min-h-tap min-w-0 items-center gap-3 text-body text-ink">
              <input type="checkbox" className="size-5 shrink-0 accent-brand" checked={Boolean(choice)} onChange={(event) => choose(service.id, event.target.checked ? {} : null)} />
              <span className="min-w-0 flex-1 [overflow-wrap:anywhere]">{service.name}</span>
              {choice ? null : <span className="shrink-0 text-right text-ink-3 tabular-nums">{money(cents(service.price))}{monthly ? <span className="block text-caption">por mês</span> : null}</span>}
            </label>
            {choice ? <div className="grid grid-cols-[5rem_minmax(0,1fr)] gap-2 pb-1 pl-8">
              <label className="grid gap-1 text-caption text-ink-3">Qtd.
                <input aria-label={`Quantidade: ${service.name}`} inputMode="numeric" value={choice.quantity} onChange={(event) => choose(service.id, { quantity: event.target.value.replace(/\D/g, '').slice(0, 3) })} className={`${fieldClass} tabular-nums`} />
              </label>
              <label className="grid gap-1 text-caption text-ink-3">{monthly ? 'Preço por mês (R$)' : 'Preço (R$)'}
                <input aria-label={`Preço nesta proposta: ${service.name}`} inputMode="decimal" value={choice.price} aria-invalid={toCents(choice.price) === null || undefined} onChange={(event) => choose(service.id, { price: event.target.value })} className={`${fieldClass} tabular-nums`} />
              </label>
              {changed ? <p className="col-span-2 flex flex-wrap items-center gap-x-2 text-caption text-ink-3">No catálogo: {money(cents(service.price))}{monthly}. Muda só nesta proposta.
                <Button variant="quiet" className="!px-2" onClick={() => choose(service.id, { price: priceText(service.price) })}>Voltar ao catálogo</Button></p> : null}
            </div> : null}
          </li>;
        })}</ul>
        {draft.missing.length ? <p className="px-4 pt-2 text-caption text-warning">Fora do catálogo, ficou de fora: {draft.missing.join(', ')}.</p> : null}
      </fieldset>}
      <div className="grid gap-3 rounded-card bg-surface-1 p-4">
        <div className="grid min-w-0 gap-3 sm:grid-cols-2">
          <Field label="Prazo" placeholder="Ex.: 15 dias" maxLength={limits.deliveryTime} value={draft.deliveryTime} onChange={(event) => setDraft({ ...draft, deliveryTime: event.target.value })} />
          <Field label="Válida até" type="date" min={dateField(new Date().toISOString())} value={draft.validUntil} onChange={(event) => setDraft({ ...draft, validUntil: event.target.value })} />
        </div>
        <TextArea label="Condições e observações" rows={3} maxLength={limits.notes} value={draft.notes} onChange={(event) => setDraft({ ...draft, notes: event.target.value })} />
      </div>
      <dl aria-live="polite" className="grid grid-cols-2 gap-3 rounded-card bg-surface-1 px-4 py-3">
        <div className="min-w-0"><dt className="text-caption text-ink-3">Pagamento único</dt><dd className="text-headline font-semibold tabular-nums text-ink [overflow-wrap:anywhere]">{money(totals.oneTimeCents)}</dd></div>
        <div className="min-w-0"><dt className="text-caption text-ink-3">Por mês</dt><dd className="text-headline font-semibold tabular-nums text-ink [overflow-wrap:anywhere]">{money(totals.monthlyCents)}</dd></div>
      </dl>
      {alert}
      <div className="grid grid-cols-2 gap-2">
        <Button disabled={busy} onClick={() => { setError(''); setStep('list'); }}>Cancelar</Button>
        <Button type="submit" variant="primary" disabled={busy || !services.length}>{busy ? <Spinner label="Calculando…" /> : 'Ver prévia'}</Button>
      </div>
    </form>
  </section>;

  return <section ref={top} tabIndex={-1} aria-label="Propostas" className="grid min-w-0 scroll-mt-20 gap-3 focus:outline-none">
    {notice ? <p role="status" className="rounded-card bg-brand-soft px-4 py-3 text-body text-ink">{notice}</p> : null}
    {alert}
    {closed ? <p className="px-4 text-body text-ink-3">Negócio ganho ou descartado não recebe proposta nova. Reabra a empresa para fazer outra.</p>
      : versions?.length ? <Button onClick={startNew}><PlusIcon size={18} aria-hidden="true" /> Nova proposta</Button> : null}
    {!versions ? (error ? <Button onClick={() => { setError(''); void load(); }}>Tentar novamente</Button> : <p className="px-4 py-6 text-center"><Spinner label="Carregando propostas…" /></p>)
      : !versions.length ? <EmptyState title="Nenhuma proposta ainda" description="Escolha serviços, ajuste preços e baixe o PDF com a sua marca."
        action={closed ? undefined : <Button variant="primary" onClick={startNew}>Fazer proposta</Button>} />
        : <ul className="grid gap-3">{versions.map((version, index) => {
          const total = cents(version.saleValue), monthly = cents(version.mrr);
          return <li key={version.id} className="grid min-w-0 gap-2 rounded-card bg-surface-1 p-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-body font-semibold text-ink">Versão {version.version}<span className="font-normal text-ink-3"> · {day(version.createdAt)}</span></p>
              <span className="rounded-full bg-surface-3 px-2.5 py-1 text-caption text-ink-2">{statusLabels[version.status] ?? version.status}</span>
            </div>
            <ul>{version.lineItems.map((line) => <li key={line.id} className="flex justify-between gap-3 text-body text-ink">
              <span className="min-w-0 [overflow-wrap:anywhere]">{line.quantity > 1 ? `${line.quantity} × ` : ''}{line.serviceName}
                {line.catalogPrice && cents(line.catalogPrice) !== cents(line.price) ? <span className="block text-caption text-ink-3">no catálogo: {money(cents(line.catalogPrice))}</span> : null}</span>
              <span className="shrink-0 text-right tabular-nums text-ink-3">{money(cents(line.price) * line.quantity)}{line.billingType === 'MONTHLY' ? <span className="block text-caption">por mês</span> : null}</span>
            </li>)}</ul>
            <p className="flex flex-wrap gap-x-4 border-t border-line pt-2 text-body font-semibold tabular-nums text-ink">
              {total > monthly || !monthly ? <span>Único: {money(total - monthly)}</span> : null}
              {monthly ? <span>Por mês: {money(monthly)}</span> : null}
            </p>
            {version.deliveryTime || version.validUntil ? <p className="text-caption text-ink-3 [overflow-wrap:anywhere]">{[version.deliveryTime && `Prazo: ${version.deliveryTime}`, version.validUntil && `Válida até ${day(version.validUntil)}`].filter(Boolean).join(' · ')}</p> : null}
            {version.notes ? <p className="whitespace-pre-wrap text-caption text-ink-3 [overflow-wrap:anywhere]">{version.notes}</p> : null}
            <div className="flex flex-wrap gap-2">
              <a href={`${base}/${encodeURIComponent(version.id)}/pdf`} download className={buttonClass('secondary')}><FilePdfIcon size={18} aria-hidden="true" /> Baixar PDF</a>
              {closed ? null : <Button variant="quiet" onClick={() => edit(version)}><PencilSimpleIcon size={18} aria-hidden="true" /> Editar</Button>}
              {version.status === 'DRAFT' && !closed ? <Button variant={index === 0 ? 'primary' : 'quiet'} disabled={busy} onClick={() => void approve(version)}><CheckIcon size={18} aria-hidden="true" /> Marcar como pronta</Button> : null}
            </div>
            {isReady(version) || version.link ? <ProposalLinkControls url={`${base}/${encodeURIComponent(version.id)}/link`} link={version.link ?? null} ready={isReady(version)} primary={index === 0}
              companyName={seller.companyName} hasWhatsapp={seller.hasWhatsapp} contact={receiver} onChanged={load} /> : null}
          </li>;
        })}</ul>}
  </section>;
}
