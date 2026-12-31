'use client';

import { useRef, useState, type FormEvent } from 'react';

import type { CommercialServiceOption } from '@/lib/commercial-ui';
import { toPlainMoney } from '@/lib/company-fields';
import { parseServiceData } from '@/lib/service-sales';
import { isValidFollowUpDelay, MAX_FOLLOW_UP_DELAY_DAYS } from '@/lib/follow-up-scheduling';
import { Button, Field, Group, Row, Select, TextArea } from './ui';

type CatalogService = CommercialServiceOption & { isActive: boolean; scope: string | null; deliverables: string | null; restrictions: string | null };
const currency = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });
const failure = 'Não foi possível salvar as configurações comerciais.';

/** Sends one change and keeps what to tell the person about it. */
function useSave() {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [message, setMessage] = useState<string | null>(null);

  async function request(url: string, method: 'POST' | 'PATCH', data: Record<string, unknown>) {
    setBusy(true);
    setError(null);
    setMessage(null);
    try {
      const response = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(data) });
      const payload = await response.json() as { error?: string; service?: CatalogService; followUpDelayDays?: number };
      if (!response.ok) throw new Error(payload.error ?? failure);
      return payload;
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : failure);
      return null;
    } finally {
      setBusy(false);
    }
  }

  const notices = <>
    {error ? <p role="alert" className="rounded-card bg-danger/10 px-4 py-3 text-body text-danger">{error}</p> : null}
    {message ? <p role="status" className="rounded-card bg-brand-soft px-4 py-3 text-body text-brand-ink">{message}</p> : null}
  </>;

  return { busy, request, notices, setError, setMessage };
}

/** Everyone sees the catalogue; only who manages the company changes it. */
export function ServiceCatalogSettings({ services: initialServices, canEdit = true }: { services: CatalogService[]; canEdit?: boolean }) {
  const [services, setServices] = useState(initialServices);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [price, setPrice] = useState('');
  const [billingType, setBillingType] = useState<CommercialServiceOption['billingType']>('ONE_TIME');
  const [scope, setScope] = useState('');
  const [deliverables, setDeliverables] = useState('');
  const [restrictions, setRestrictions] = useState('');
  const nameRef = useRef<HTMLInputElement>(null);
  const { busy, request, notices, setError, setMessage } = useSave();
  const active = services.filter((service) => service.isActive).length;

  function resetService() {
    setEditingId(null);
    setName('');
    setPrice('');
    setBillingType('ONE_TIME');
    setScope('');
    setDeliverables('');
    setRestrictions('');
  }

  async function saveService(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const data = parseServiceData({ name, price: toPlainMoney(price), billingType, scope, deliverables, restrictions });
    if (!data) {
      setMessage(null);
      setError('Informe nome, preço não negativo com até duas casas decimais e tipo de cobrança válido.');
      return;
    }
    const payload = await request(editingId ? `/api/services/${editingId}` : '/api/services', editingId ? 'PATCH' : 'POST', data);
    if (!payload?.service) return;
    const service = payload.service;
    setServices((previous) => [...previous.filter((item) => item.id !== service.id), service].sort((a, b) => a.name.localeCompare(b.name, 'pt-BR')));
    setMessage(editingId ? 'Serviço atualizado.' : 'Serviço adicionado.');
    resetService();
  }

  function editService(service: CatalogService) {
    setEditingId(service.id);
    setName(service.name);
    setPrice(service.price);
    setBillingType(service.billingType);
    setScope(service.scope ?? '');
    setDeliverables(service.deliverables ?? '');
    setRestrictions(service.restrictions ?? '');
    setError(null);
    setMessage(null);
    nameRef.current?.focus();
  }

  async function archiveService(service: CatalogService) {
    const payload = await request(`/api/services/${service.id}`, 'PATCH', { isActive: false });
    if (!payload?.service) return;
    setServices((previous) => previous.map((item) => item.id === service.id ? payload.service! : item));
    if (editingId === service.id) resetService();
    setMessage('Serviço arquivado. Vendas anteriores mantêm os valores registrados.');
  }

  return <div className="space-y-section">
    {notices}
    <Group title="Serviços" footer={`${active} ${active === 1 ? 'ativo' : 'ativos'}. O catálogo é da equipe; as mudanças valem para os próximos fechamentos.`}>
      {services.map((service) => <Row key={service.id} className="flex-wrap gap-y-0">
        <div className="w-full min-w-0 sm:w-auto sm:flex-1">
          <p className="text-body font-semibold text-ink [overflow-wrap:anywhere]">{service.name}</p>
          <p className="text-caption text-ink-3">
            {currency.format(Number(service.price))} · {service.billingType === 'MONTHLY' ? 'Mensal' : 'Cobrança única'} · <span className={service.isActive ? 'text-success' : 'text-ink-4'}>{service.isActive ? 'Ativo' : 'Arquivado'}</span>
          </p>
        </div>
        {canEdit ? <div className="-ml-4 flex gap-1 sm:ml-0">
          <Button variant="quiet" disabled={busy} aria-label={`Editar ${service.name}`} onClick={() => editService(service)}>Editar</Button>
          {service.isActive ? <Button variant="quiet" className="!text-danger" disabled={busy} aria-label={`Arquivar ${service.name}`} onClick={() => void archiveService(service)}>Arquivar</Button> : null}
        </div> : <ServiceDetails service={service} />}
      </Row>)}
      {!services.length ? <Row><span className="text-body text-ink-3">Nenhum serviço cadastrado.</span></Row> : null}
    </Group>

    {canEdit ? <form onSubmit={saveService}>
      <fieldset disabled={busy} className="min-w-0 space-y-4">
        <legend className="sr-only">{editingId ? 'Editar serviço' : 'Novo serviço'}</legend>
        <Group title={editingId ? 'Editar serviço' : 'Novo serviço'} footer="Escopo, entregáveis e restrições ajudam o Darwin a indicar o serviço certo.">
          <Row><Field label="Nome" ref={nameRef} required value={name} onChange={(event) => setName(event.target.value)} className="flex-1" /></Row>
          <Row className="flex-col !items-stretch sm:flex-row sm:!items-start">
            <Field label="Preço" hint="Em reais. No mensal, o valor por mês." required inputMode="decimal" value={price} onChange={(event) => setPrice(event.target.value)} className="sm:flex-1" />
            <Select label="Cobrança" value={billingType} onChange={(event) => setBillingType(event.target.value as CommercialServiceOption['billingType'])} className="sm:flex-1"><option value="ONE_TIME">Cobrança única</option><option value="MONTHLY">Mensal</option></Select>
          </Row>
          <Row><TextArea label="Escopo comercial" maxLength={3000} rows={3} value={scope} onChange={(event) => setScope(event.target.value)} placeholder="Para quais necessidades este serviço serve?" className="flex-1" /></Row>
          <Row><TextArea label="Entregáveis" maxLength={3000} rows={3} value={deliverables} onChange={(event) => setDeliverables(event.target.value)} placeholder="O que será entregue?" className="flex-1" /></Row>
          <Row><TextArea label="Restrições" maxLength={3000} rows={3} value={restrictions} onChange={(event) => setRestrictions(event.target.value)} placeholder="Limites e condições importantes" className="flex-1" /></Row>
        </Group>
        <div className="flex flex-col gap-2 sm:flex-row">
          <Button type="submit" variant="primary">{busy ? 'Salvando…' : editingId ? 'Salvar serviço' : 'Adicionar serviço'}</Button>
          {editingId ? <Button variant="quiet" onClick={resetService}>Cancelar edição</Button> : null}
        </div>
      </fieldset>
    </form> : null}
  </div>;
}

/** What the service covers, for who reads the catalogue without changing it. */
function ServiceDetails({ service }: { service: CatalogService }) {
  const details = ([['Escopo', service.scope], ['Entregáveis', service.deliverables], ['Restrições', service.restrictions]] as const).filter(([, text]) => text);
  if (!details.length) return null;
  return <dl className="w-full space-y-1 pb-2 text-caption">
    {details.map(([label, text]) => <div key={label}>
      <dt className="font-semibold text-ink-3">{label}</dt>
      <dd className="whitespace-pre-line text-ink-2 [overflow-wrap:anywhere]">{text}</dd>
    </div>)}
  </dl>;
}

export function FollowUpSettings({ followUpDelayDays }: { followUpDelayDays: number }) {
  const [delay, setDelay] = useState(String(followUpDelayDays));
  const { busy, request, notices, setError, setMessage } = useSave();

  async function saveDelay(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = Number(delay);
    if (!isValidFollowUpDelay(value)) {
      setMessage(null);
      setError(`Informe um número inteiro entre 1 e ${MAX_FOLLOW_UP_DELAY_DAYS} dias.`);
      return;
    }
    const payload = await request('/api/commercial-settings', 'PATCH', { followUpDelayDays: value });
    if (payload?.followUpDelayDays) {
      setDelay(String(payload.followUpDelayDays));
      setMessage(`Intervalo salvo: ${payload.followUpDelayDays} ${payload.followUpDelayDays === 1 ? 'dia' : 'dias'}.`);
    }
  }

  return <form onSubmit={saveDelay} noValidate className="space-y-4">
    {notices}
    <Group title="Prazo de retorno" footer="Usado ao entrar em Follow-up sem escolher uma data. Retornos já agendados mantêm seu vencimento.">
      <Row><Field label="Intervalo do retorno (dias)" type="number" required min="1" max={MAX_FOLLOW_UP_DELAY_DAYS} step="1" inputMode="numeric" disabled={busy} value={delay} onChange={(event) => setDelay(event.target.value)} className="flex-1" /></Row>
    </Group>
    <Button type="submit" variant="primary" disabled={busy} className="w-full sm:w-auto">Salvar intervalo</Button>
  </form>;
}
