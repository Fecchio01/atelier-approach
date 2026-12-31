'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { FileTextIcon, GlobeIcon, InstagramLogoIcon, MapPinIcon, PhoneIcon, TrashIcon, WhatsappLogoIcon, XIcon } from '@phosphor-icons/react';
import { mainFunnelStages, normalizeFunnelStage, stageLabels, type FunnelStage } from '@/lib/funnel';
import type { CrmLead } from './kanban-board';
import { googleMapsSearchUrl } from '@/lib/google-maps-url';
import { normalizePublishedPhone, phoneToWhatsAppHref, toWhatsAppHref } from '@/lib/contact-links';

import { displayCompanyName } from '@/lib/display-name';
import { getBusinessNicheLabel } from '@/lib/business-category';
import { getSelectedServiceSummary, type CommercialServiceOption } from '@/lib/commercial-ui';
import { parseMoney, toPlainMoney } from '@/lib/company-fields';
import { priceInCents } from '@/lib/service-sales';
import { formatReportNote } from '@/lib/report-notes';
import { activityLabels, channelLabels } from '@/lib/labels';
import { formatMeetingDateTimeLocal } from '@/lib/meeting-scheduling';
import { parseCrmTaskLocalDateTime } from '@/lib/crm-task-datetime';
import { discardReasonText, isDiscardReason } from '@/lib/discard-reasons';
import { CrmTaskForm, type CrmTaskFormMember } from './crm-task-form';
import { LeadProposalsPanel } from './lead-proposals-panel';
import { LeadCadencePanel } from './lead-cadence-panel';
import { MessageComposer } from './message-composer';
import { Button, buttonClass, fieldClass } from './ui';
import { Menu } from './ui/menu';
import { contactProps, contactSavedEvent, dateTimeLabel as nextActionLabel, type ContactSaved } from '@/lib/contact-outcome';

type Stage = FunnelStage;
type FollowUpAction = 'COMPLETE' | 'CANCEL' | 'RESCHEDULE';
type DetailTab = 'SUMMARY' | 'HISTORY' | 'SALE' | 'PROPOSAL' | 'CADENCE';
const tabs = [['SUMMARY', 'Resumo'], ['HISTORY', 'Histórico'], ['SALE', 'Venda'], ['PROPOSAL', 'Proposta'], ['CADENCE', 'Cadência']] as const;
/** Winning is registered in "Venda"; discarding asks for the reason. */
const stageChoices: { stage: Stage; label: string }[] = [
  ...mainFunnelStages.filter((stage) => stage !== 'WON').map((stage) => ({ stage, label: stageLabels[stage] })),
  { stage: 'NO_RESPONSE', label: stageLabels.NO_RESPONSE }
];
const currency = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL' });

const historyChannels: Record<string, string> = channelLabels;
const historyLabels: Record<string, string> = {
  ...activityLabels, CONTACT: 'Contato', STAGE_CHANGE: 'Etapa alterada'
};

function dateTimeLabel(value: string) {
  return new Date(value).toLocaleString('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' });
}

/** What was typed in a date and time field, read as São Paulo time whatever the device's zone. */
const typedInstant = (value: string) => parseCrmTaskLocalDateTime(value)?.toISOString() ?? null;

const sectionTitle = 'px-4 pb-2 text-caption font-semibold text-ink-3';
const sectionBody = 'grid min-w-0 gap-3 rounded-card bg-surface-1 p-4';
const labelClass = 'grid min-w-0 gap-1.5 text-caption font-medium text-ink-3';
const inputClass = `${fieldClass} font-normal`;

export function LeadDetailModal({ lead: initialLead, services, followUpDelayDays, members = [], currentMemberId, canDelete = true, intent, startProposal = false, onProposalStarted, onClose, onUpdated, onStagePending, onMove, onDeleted }: { lead: CrmLead; services: CommercialServiceOption[]; followUpDelayDays: number; members?: CrmTaskFormMember[]; currentMemberId?: string | null; canDelete?: boolean; /** Opened by a move that needs something typed first. */ intent?: 'SALE' | 'MEETING'; /** "Fazer proposta" was chosen in the search window. */ startProposal?: boolean; onProposalStarted?: () => void; onClose: () => void; onUpdated: (stage?: Stage) => void; onStagePending?: (stage: Stage | null) => void; /** A plain change of stage, made by the funnel so that it offers the same undo. Answers with what went wrong. */ onMove?: (stage: Stage, from: CrmLead) => Promise<string | null>; onDeleted: (id: string) => void }) {
  const router = useRouter();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const confirmCancelRef = useRef<HTMLButtonElement>(null);
  const wasConfirmingRef = useRef(false);
  const [savingId, setSavingId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [detailLoadError, setDetailLoadError] = useState<string | null>(null);
  const [lead, setLead] = useState(initialLead);
  const [loadingDetails, setLoadingDetails] = useState(initialLead.detailsLoaded === false);
  const [reloadAttempt, setReloadAttempt] = useState(0);
  const [financialsSaved, setFinancialsSaved] = useState(false);
  const [taskFormOpen, setTaskFormOpen] = useState(false);
  const [confirmingReturn, setConfirmingReturn] = useState(false);
  const [followUpAt, setFollowUpAt] = useState<Record<string, string>>({});
  const [meetingAtInput, setMeetingAtInput] = useState(formatMeetingDateTimeLocal(lead.meetingAt));
  const [saleValues, setSaleValues] = useState<Record<string, string>>({});
  const [mrrValues, setMrrValues] = useState<Record<string, string>>({});
  const [selectedServiceIds, setSelectedServiceIds] = useState<string[]>([]);
  const [salePrices, setSalePrices] = useState<Record<string, string>>({});
  const [saleMode, setSaleMode] = useState<'SERVICES' | 'MANUAL'>('SERVICES');
  const [activeTab, setActiveTab] = useState<DetailTab>(intent === 'SALE' ? 'SALE' : 'SUMMARY');
  const [stageDraft, setStageDraft] = useState<Stage>(intent === 'MEETING' ? 'MEETING' : normalizeFunnelStage(lead.stage));
  const [proposalRequested, setProposalRequested] = useState(false);
  function makeProposal() {
    setActiveTab('PROPOSAL');
    setProposalRequested(true);
  }
  useEffect(() => {
    if (!startProposal) return;
    makeProposal();
    onProposalStarted?.();
    // Only the request matters; the callbacks are new on every render.
  }, [startProposal]);
  const seenStage = useRef(`${lead.id}:${lead.stage}`);
  const headerFollowUpOrigin = lead.followUpOriginStage ?? lead.followUps.find((item) => item.state === 'PENDING')?.returnStage ?? null;

  useEffect(() => {
    const previousFocus = document.activeElement as HTMLElement | null;
    const dialog = dialogRef.current;
    const overflow = document.body.style.overflow;
    dialog?.showModal();
    document.body.style.overflow = 'hidden';
    closeRef.current?.focus();
    return () => { dialog?.close(); document.body.style.overflow = overflow; previousFocus?.focus(); };
  }, []);

  useEffect(() => {
    if (initialLead.detailsLoaded !== false) return;
    const controller = new AbortController();
    let active = true;
    setLoadingDetails(true);
    setDetailLoadError(null);
    fetch(`/api/leads/${encodeURIComponent(initialLead.id)}`, { signal: controller.signal })
      .then(async (response) => {
        const payload = await response.json() as { error?: string; lead?: CrmLead };
        if (!response.ok || !payload.lead) throw new Error(payload.error ?? 'Não foi possível carregar os detalhes da empresa.');
        if (active) setLead(payload.lead);
      })
      .catch((requestError: unknown) => {
        if (active && !(requestError instanceof DOMException && requestError.name === 'AbortError')) {
          setDetailLoadError(requestError instanceof Error ? requestError.message : 'Não foi possível carregar os detalhes da empresa.');
        }
      })
      .finally(() => { if (active) setLoadingDetails(false); });
    return () => { active = false; controller.abort(); };
  }, [initialLead.detailsLoaded, initialLead.id, reloadAttempt]);

  /** Brings the history and returns up to date; null when the server could not be asked. */
  const reload = useCallback(async () => {
    try {
      const response = await fetch(`/api/leads/${encodeURIComponent(initialLead.id)}`, { cache: 'no-store' });
      const payload = await response.json() as { lead?: CrmLead };
      if (!response.ok || !payload.lead) return null;
      setLead(payload.lead);
      return payload.lead;
    } catch {
      return null;
    }
  }, [initialLead.id]);

  // Changed from outside this window (an undo, someone else): the list arrives with a newer version.
  const seenVersion = useRef(lead.version);
  seenVersion.current = lead.version;
  useEffect(() => {
    if (initialLead.version !== undefined && seenVersion.current !== undefined && initialLead.version > seenVersion.current) void reload();
  }, [initialLead.version, reload]);

  useEffect(() => {
    // Only a change of the company's stage resets the choice; opening does not undo the intent.
    if (seenStage.current === `${lead.id}:${lead.stage}`) return;
    seenStage.current = `${lead.id}:${lead.stage}`;
    setStageDraft(normalizeFunnelStage(lead.stage));
  }, [lead.id, lead.stage]);

  useEffect(() => {
    setMeetingAtInput(formatMeetingDateTimeLocal(lead.meetingAt));
  }, [lead.id, lead.meetingAt]);

  useEffect(() => {
    if (confirmingReturn) {
      confirmCancelRef.current?.focus();
      wasConfirmingRef.current = true;
    } else if (wasConfirmingRef.current) {
      menuRef.current?.querySelector('button')?.focus();
      wasConfirmingRef.current = false;
    }
  }, [confirmingReturn]);

  async function updateLead(id: string, details: Record<string, unknown>) {
    setSavingId(id);
    setError(null);
    try {
      const response = await fetch(`/api/leads/${id}`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({
          ...details,
          ...(details.stage ? { expectedStage: lead.stage, expectedStageEnteredAt: lead.stageEnteredAt } : {}),
          ...(typeof lead.version === 'number' ? { expectedVersion: lead.version } : {})
        })
      });
      const payload = (await response.json()) as { code?: string; error?: string; lead?: CrmLead; currentVersion?: number };
      if (response.status === 409 && ['STAGE_CONFLICT', 'LEAD_VERSION_CONFLICT'].includes(payload.code ?? '')) {
        const message = 'Outra pessoa atualizou esta empresa. Confira a etapa atual antes de tentar novamente.';
        setError(message);
        try {
          const freshResponse = await fetch(`/api/leads/${encodeURIComponent(id)}`, { cache: 'no-store' });
          const fresh = await freshResponse.json() as { lead?: CrmLead };
          if (!freshResponse.ok || !fresh.lead) throw new Error('DETAIL_RELOAD_FAILED');
          setLead(fresh.lead);
          setStageDraft(normalizeFunnelStage(fresh.lead.stage));
        } catch {
          setError(`${message} Não foi possível carregar os detalhes atuais. Feche e abra a empresa novamente.`);
        } finally {
          router.refresh();
        }
        return false;
      }
      if (!response.ok) throw new Error(payload.error ?? 'Não foi possível atualizar a empresa.');
      let updatedStage = payload.lead?.stage ? normalizeFunnelStage(payload.lead.stage) : undefined;
      if (payload.lead) {
        setLead((current) => current ? {
          ...current,
          ...payload.lead,
          activities: current.activities,
          followUps: current.followUps,
          detailsLoaded: true
        } : current);
      }
      // The change is already saved here: failing to reload only leaves the details behind.
      const fresh = await reload();
      if (fresh) updatedStage = normalizeFunnelStage(fresh.stage);
      else if (details.followUpAction) setError('A alteração foi salva, mas não foi possível atualizar os detalhes. Feche e abra a empresa novamente.');
      onUpdated(updatedStage);
      return true;
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Não foi possível atualizar a empresa.');
      return false;
    } finally {
      setSavingId(null);
    }
  }

  async function refreshAfterTaskSave() {
    setTaskFormOpen(false);
    if (!await reload()) setError('A ação foi criada, mas não foi possível atualizar o histórico. Feche e abra a empresa novamente.');
    router.refresh();
  }

  // "Como foi?" changes the company while this window is open.
  useEffect(() => {
    const saved = (event: Event) => {
      if ((event as CustomEvent<ContactSaved>).detail.leadId === initialLead.id) void reload();
    };
    window.addEventListener(contactSavedEvent, saved);
    return () => window.removeEventListener(contactSavedEvent, saved);
  }, [initialLead.id, reload]);

  async function move(target: Stage) {
    if (!onMove) return;
    setError(null);
    // Discarding first asks for the reason: nothing changes here until it is chosen.
    if (target !== 'DISCARDED') { setStageDraft(target); setSavingId(lead.id); }
    const problem = await onMove(target, lead);
    if (target === 'DISCARDED') return;
    if (problem) setError(problem);
    if (!await reload() || problem) setStageDraft(normalizeFunnelStage(lead.stage));
    setSavingId(null);
  }

  /** Only a meeting (needs its date) and reopening a sale (reverses it) wait for a confirmation. */
  function chooseStage(target: Stage) {
    const current = normalizeFunnelStage(lead.stage);
    if (target === 'DISCARDED') void move(target);
    else if (target === current || target === 'MEETING' || current === 'WON') setStageDraft(target);
    else void move(target);
  }

  async function saveStageChange(id: string) {
    if (stageDraft === 'WON') return;
    const stageChanged = stageDraft !== normalizeFunnelStage(lead.stage);
    const meetingDateChanged = meetingAtInput !== formatMeetingDateTimeLocal(lead.meetingAt);
    if (!stageChanged && !(stageDraft === 'MEETING' && meetingDateChanged)) return;
    const details: Record<string, unknown> = {};
    if (stageChanged) details.stage = stageDraft;
    if (stageDraft === 'MEETING') {
      details.meetingAt = typedInstant(meetingAtInput);
      if (meetingAtInput && !details.meetingAt) return setError('Informe uma data e hora válidas no horário de Brasília.');
    }
    if (stageChanged) onStagePending?.(stageDraft);
    const saved = await updateLead(id, details);
    if (!saved && stageChanged) onStagePending?.(null);
  }

  async function scheduleFollowUp(lead: CrmLead) {
    const active = lead.followUps.find((followUp) => followUp.state === 'PENDING');
    if (!active) return move('FOLLOW_UP');
    const dueAt = typedInstant(followUpAt[lead.id] ?? '');
    if (!dueAt) {
      setError('Informe a data e hora do retorno.');
      return;
    }
    await updateLead(lead.id, { followUpAction: 'RESCHEDULE', followUpId: active.id, followUpAt: dueAt });
  }

  async function closeLead(id: string) {
    if (saleMode === 'MANUAL') {
      const saleValue = toPlainMoney(saleValues[id] ?? '');
      const mrr = toPlainMoney(mrrValues[id] ?? '');
      try { priceInCents(saleValue); priceInCents(mrr); } catch {
        setError('Informe valores válidos para venda e mensalidade, com até duas casas decimais.');
        return;
      }
      await updateLead(id, { stage: 'WON', saleValue: Number(saleValue), mrr: Number(mrr) });
      return;
    }
    await updateLead(id, { stage: 'WON', serviceItems: selectedServiceIds.map((serviceId) => ({ id: serviceId, price: toPlainMoney(salePrices[serviceId] ?? '') })) });
  }

  async function saveFinancials(id: string) {
    setFinancialsSaved(false);
    const details: Record<string, number> = {};
    for (const [key, value] of [['saleValue', saleValues[id]], ['mrr', mrrValues[id]]] as const) {
      if (value === undefined || !value.trim()) continue;
      const number = parseMoney(value);
      if (number === null) {
        setError('Informe valores válidos, como 1.500,50.');
        return;
      }
      details[key] = number;
    }
    if (!Object.keys(details).length) {
      setError('Informe um valor para atualizar a venda.');
      return;
    }
    if (await updateLead(id, details)) setFinancialsSaved(true);
  }

  async function restoreToResearch(id: string) {
    setSavingId(id);
    setError(null);
    try {
      const response = await fetch(`/api/leads/${id}`, { method: 'DELETE' });
      const payload = (await response.json()) as { error?: string };
      if (!response.ok) throw new Error(payload.error ?? 'Não foi possível devolver a empresa para a pesquisa.');
      onDeleted(id);
    } catch (requestError) {
      setError(requestError instanceof Error ? requestError.message : 'Não foi possível devolver a empresa para a pesquisa.');
    } finally {
      setSavingId(null);
    }
  }

  function updateFollowUp(id: string, followUpId: string, followUpAction: FollowUpAction) {
    return updateLead(id, { followUpAction, followUpId });
  }

  const name = displayCompanyName(lead.name);
  const stage = normalizeFunnelStage(lead.stage);
  const saving = savingId === lead.id;
  const stageChanged = stageDraft !== stage;
  const meetingDateChanged = meetingAtInput !== formatMeetingDateTimeLocal(lead.meetingAt);
  const nextAction = initialLead.nextAction;
  const late = Boolean(nextAction && !nextAction.done && Date.parse(nextAction.at) < Date.now());
  const nextOwner = nextAction?.ownerId ? members.find(({ id }) => id === nextAction.ownerId)?.name : null;
  const lastDiscard = lead.activities.find((activity) => activity.type === 'DISCARDED');
  const discard = lastDiscard
    ? isDiscardReason(lastDiscard.discardReason) ? { reason: lastDiscard.discardReason, note: lastDiscard.discardNote ?? null } : null
    : initialLead.discard;
  const contacts = contactLinks(lead);

  const meetingField = <label className={labelClass}>Data e hora da reunião (horário de Brasília)
    <input aria-label="Data e hora da reunião" type="datetime-local" value={meetingAtInput} onChange={(event) => setMeetingAtInput(event.target.value)} className={inputClass} />
  </label>;

  function renderSummary() {
    const activeFollowUp = lead.followUps.find((followUp) => followUp.state === 'PENDING');
    const showFollowUp = Boolean(activeFollowUp) || ['IN_CONVERSATION', 'QUALIFIED', 'PROPOSAL', 'MEETING'].includes(stage);
    const facts: [string, string][] = [
      ['Nicho', getBusinessNicheLabel(lead.category)],
      ...(lead.address ? [['Endereço', lead.address] as [string, string]] : []),
      ...(lead.phone ? [['Telefone publicado', lead.phone] as [string, string]] : []),
      ...(lead.phone || lead.whatsapp ? [['WhatsApp', toWhatsAppHref(lead.whatsapp) ? 'WhatsApp publicado; funcionamento não confirmado' : 'WhatsApp não confirmado'] as [string, string]] : [])
    ];
    return <div className="grid gap-section">
      {stage === 'MEETING' && !stageChanged ? <section>
        <h3 className={sectionTitle}>Reunião</h3>
        <div className={sectionBody}>
          {meetingField}
          <Button variant="primary" disabled={saving || !meetingDateChanged} onClick={() => void saveStageChange(lead.id)}>{saving ? 'Salvando…' : 'Salvar data da reunião'}</Button>
        </div>
      </section> : null}
      {showFollowUp ? <section>
        <h3 className={sectionTitle}>Retorno</h3>
        <div className={sectionBody}>
          {activeFollowUp ? <>
            <p className="text-body text-ink">Retorno atual: <time dateTime={activeFollowUp.dueDate}>{dateTimeLabel(activeFollowUp.dueDate)}</time></p>
            <label className={labelClass}>Nova data para reagendamento
              <input aria-label="Data do retorno" type="datetime-local" value={followUpAt[lead.id] ?? ''} onChange={(event) => setFollowUpAt({ ...followUpAt, [lead.id]: event.target.value })} className={inputClass} />
            </label>
            <Button disabled={saving} onClick={() => void scheduleFollowUp(lead)}>Reagendar retorno</Button>
            <div className="grid gap-2 sm:grid-cols-2">
              <Button disabled={saving} onClick={() => void updateFollowUp(lead.id, activeFollowUp.id, 'COMPLETE')}>Concluir retorno</Button>
              <Button variant="quiet" disabled={saving} onClick={() => void updateFollowUp(lead.id, activeFollowUp.id, 'CANCEL')}>Cancelar retorno</Button>
            </div>
          </> : <Button disabled={saving} onClick={() => void scheduleFollowUp(lead)}>Agendar retorno</Button>}
          <p className="text-caption text-ink-3">Ao entrar em Follow-up, o retorno é agendado automaticamente em {followUpDelayDays} {followUpDelayDays === 1 ? 'dia' : 'dias'}.</p>
        </div>
      </section> : null}
      <section>
        <h3 className={sectionTitle}>Empresa</h3>
        <dl className="rounded-card bg-surface-1 px-4">
          {facts.map(([term, value]) => <div key={term} className="border-t border-line py-2.5 first:border-t-0">
            <dt className="text-caption text-ink-3">{term}</dt>
            <dd className="text-body text-ink [overflow-wrap:anywhere]">{value}</dd>
          </div>)}
        </dl>
      </section>
      {lead.stage !== 'DISCARDED' ? <button type="button" disabled={saving} onClick={() => void move('DISCARDED')} className="min-h-tap justify-self-center rounded-control px-4 text-body font-semibold text-danger hover:bg-danger/10 disabled:opacity-45">Descartar empresa</button> : null}
    </div>;
  }

  function renderSale() {
    const plainPrices = Object.fromEntries(Object.entries(salePrices).map(([id, price]) => [id, toPlainMoney(price)]));
    const summary = getSelectedServiceSummary(services, selectedServiceIds, plainPrices);
    const invalidSalePrice = selectedServiceIds.some((id) => {
      try { priceInCents(plainPrices[id]); return false; } catch { return true; }
    });
    const invalidManualValues = saleMode === 'MANUAL' && [saleValues[lead.id], mrrValues[lead.id]].some((value) => {
      try { priceInCents(toPlainMoney(value ?? '')); return false; } catch { return true; }
    });
    if (lead.stage === 'WON') return <div className={sectionBody}>
      <p className="text-body text-ink-2">Negócio ganho. Venda: {currency.format(Number(lead.saleValue ?? 0))}. MRR: {currency.format(Number(lead.mrr ?? 0))}. Você pode corrigir os valores manualmente.</p>
      <div className="grid grid-cols-2 gap-3">
        <label className={labelClass}>Valor da venda
          <input aria-label="Valor da venda" inputMode="decimal" type="text" value={saleValues[lead.id] ?? lead.saleValue ?? ''} onChange={(event) => { setFinancialsSaved(false); setSaleValues({ ...saleValues, [lead.id]: event.target.value }); }} className={inputClass} />
        </label>
        <label className={labelClass}>Mensalidade (MRR)
          <input aria-label="Mensalidade (MRR)" inputMode="decimal" type="text" value={mrrValues[lead.id] ?? lead.mrr ?? ''} onChange={(event) => { setFinancialsSaved(false); setMrrValues({ ...mrrValues, [lead.id]: event.target.value }); }} className={inputClass} />
        </label>
      </div>
      <Button variant="primary" disabled={saving} onClick={() => void saveFinancials(lead.id)}>{saving ? 'Salvando valores…' : 'Salvar valores da venda'}</Button>
      {financialsSaved ? <p role="status" className="text-body text-brand-ink">Valores da venda salvos.</p> : null}
    </div>;

    return <div className="grid gap-3">
      <div className="grid grid-cols-2 gap-1 rounded-control bg-surface-2 p-0.5" role="group" aria-label="Forma de registrar venda">
        {([['SERVICES', 'Selecionar serviço'], ['MANUAL', 'Informar valores manualmente']] as const).map(([mode, label]) => <button key={mode} type="button" aria-pressed={saleMode === mode} onClick={() => setSaleMode(mode)} className={`min-h-tap rounded-[calc(var(--radius-control)-2px)] px-2 text-caption font-semibold ${saleMode === mode ? 'bg-surface-3 text-ink shadow-raised' : 'text-ink-3'}`}>{label}</button>)}
      </div>
      {saleMode === 'SERVICES' ? <>
        <fieldset disabled={saving} className="min-w-0">
          <legend className={sectionTitle}>Serviços vendidos</legend>
          {services.length ? <ul className="rounded-card bg-surface-1 px-4">{services.map((service) => {
            const selected = selectedServiceIds.includes(service.id);
            return <li key={service.id} className="grid min-w-0 gap-2 border-t border-line py-2.5 first:border-t-0 sm:grid-cols-[minmax(0,1fr)_11rem] sm:items-center">
              <label className="flex min-h-tap min-w-0 items-center gap-3">
                <input type="checkbox" checked={selected} onChange={(event) => {
                  if (event.target.checked) {
                    setSelectedServiceIds((previous) => [...previous, service.id]);
                    setSalePrices((previous) => ({ ...previous, [service.id]: previous[service.id] ?? service.price }));
                  } else setSelectedServiceIds((previous) => previous.filter((id) => id !== service.id));
                }} className="size-5 shrink-0 accent-brand" />
                <span className="min-w-0 text-body text-ink [overflow-wrap:anywhere]">{service.name}<span className="block text-caption text-ink-3">Preço padrão: {currency.format(Number(service.price))} · {service.billingType === 'MONTHLY' ? 'Mensal' : 'Cobrança única'}</span></span>
              </label>
              {selected ? <label className={labelClass}>Preço nesta venda
                <input aria-label={`Preço nesta venda: ${service.name}`} inputMode="decimal" type="text" value={salePrices[service.id] ?? service.price} onChange={(event) => setSalePrices((previous) => ({ ...previous, [service.id]: event.target.value }))} className={inputClass} />
              </label> : null}
            </li>;
          })}</ul> : <p className={`${sectionBody} text-body text-ink-3`}>Nenhum serviço ativo. Cadastre serviços nas Configurações comerciais ou feche sem valores.</p>}
        </fieldset>
        <div aria-live="polite" aria-label="Resumo da venda" className="rounded-card bg-surface-1 px-4 py-3">
          <p className="text-caption text-ink-3">Total da venda</p>
          <p className="text-title font-semibold tabular-nums text-ink">{currency.format(summary.saleValue)}</p>
          <p className="text-body text-ink-2">Mensalidade (MRR): {currency.format(summary.mrr)}</p>
        </div>
        {!selectedServiceIds.length ? <p className="px-4 text-caption text-warning">Os valores desta venda ficarão em zero.</p> : null}
        {invalidSalePrice ? <p role="alert" className="px-4 text-body text-danger">Use preços com até duas casas decimais.</p> : null}
      </> : <div className={sectionBody}>
        <p className="text-body text-ink-3">Informe os valores acordados. Esses números serão registrados diretamente na venda.</p>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className={labelClass}>Valor da venda
            <input aria-label="Valor manual da venda" inputMode="decimal" type="text" value={saleValues[lead.id] ?? ''} onChange={(event) => setSaleValues({ ...saleValues, [lead.id]: event.target.value })} className={inputClass} />
          </label>
          <label className={labelClass}>Mensalidade (MRR)
            <input aria-label="Mensalidade (MRR) manual" inputMode="decimal" type="text" value={mrrValues[lead.id] ?? ''} onChange={(event) => setMrrValues({ ...mrrValues, [lead.id]: event.target.value })} className={inputClass} />
          </label>
        </div>
        {invalidManualValues ? <p role="alert" className="text-body text-danger">Informe valores válidos, com até duas casas decimais.</p> : null}
      </div>}
      <Button variant="primary" disabled={saving || (saleMode === 'SERVICES' ? invalidSalePrice : invalidManualValues)} onClick={() => void closeLead(lead.id)}>{saving ? 'Fechando…' : 'Fechar negócio'}</Button>
    </div>;
  }

  function renderHistory() {
    if (!lead.activities.length) return <p className="px-4 py-12 text-center text-body text-ink-3">Sem atividade registrada.</p>;
    return <ol className="rounded-card bg-surface-1 px-4" aria-label="Histórico de atividades">
      {lead.activities.map((activity) => <li key={activity.id} className="border-t border-line py-3 first:border-t-0">
        <p className="flex flex-wrap gap-x-2 text-caption text-ink-3"><strong className="font-semibold text-ink">{historyLabels[activity.type] ?? activity.type}</strong>{activity.channel ? <span>{historyChannels[activity.channel] ?? activity.channel}</span> : null}<time dateTime={activity.createdAt}>{dateTimeLabel(activity.createdAt)}</time></p>
        <p className="mt-1 text-body text-ink-2 [overflow-wrap:anywhere]">{formatReportNote(activity.note)}</p>
        {isDiscardReason(activity.discardReason) ? <p className="text-body font-semibold text-ink [overflow-wrap:anywhere]">Motivo: {discardReasonText({ reason: activity.discardReason, note: activity.discardNote ?? null })}</p> : null}
        <p className="mt-0.5 text-caption text-ink-4 [overflow-wrap:anywhere]">{activity.actorName ?? 'Membro da equipe'}</p>
      </li>)}
    </ol>;
  }

  return <dialog ref={dialogRef} aria-modal="true" aria-labelledby="lead-detail-title" data-testid="lead-modal-backdrop" onCancel={(event) => { event.preventDefault(); if (confirmingReturn) { if (!saving) setConfirmingReturn(false); } else onClose(); }} onClick={(event) => { if (event.target === event.currentTarget && !confirmingReturn) onClose(); }} className="fixed inset-0 m-0 h-dvh max-h-dvh w-full max-w-none items-center justify-center overflow-hidden bg-transparent text-ink backdrop:bg-scrim open:flex">
    <div data-testid="lead-modal-surface" className="relative flex h-full w-full flex-col overflow-hidden bg-canvas transition-[translate,opacity] duration-200 starting:translate-y-2 starting:opacity-0 motion-reduce:transition-none md:h-[min(50rem,calc(100dvh-3rem))] md:w-[40rem] md:rounded-sheet md:border md:border-line md:shadow-float">
      <div inert={confirmingReturn} className="flex min-h-0 flex-1 flex-col">
        <header className="flex shrink-0 items-start gap-1 pl-4 pr-2 pb-2 pt-[max(0.75rem,env(safe-area-inset-top))] md:pl-6 md:pr-4 md:pt-4">
          <h2 id="lead-detail-title" className="min-w-0 flex-1 pt-1.5 text-title font-semibold text-ink [overflow-wrap:anywhere]">{name}</h2>
          {canDelete ? <div ref={menuRef}>
            <Menu label="Mais opções" items={[{ label: 'Devolver para pesquisa', heading: 'Apaga o histórico', danger: true, onSelect: () => { setError(null); setConfirmingReturn(true); } }]} />
          </div> : null}
          <button ref={closeRef} type="button" aria-label="Fechar detalhes" onClick={onClose} className="flex size-tap shrink-0 items-center justify-center rounded-full text-ink-3 hover:bg-surface-2 hover:text-ink"><XIcon size={20} weight="bold" aria-hidden="true" /></button>
        </header>
        <div data-testid="lead-modal-scroll" className="thin-scrollbar min-h-0 flex-1 touch-pan-y overflow-y-auto overscroll-y-contain px-4 pb-[max(1.25rem,env(safe-area-inset-bottom))] md:px-6" style={{ WebkitOverflowScrolling: 'touch' }}>
          <div className="grid grid-cols-[minmax(0,1fr)] gap-3">
            {error && !confirmingReturn ? <p role="alert" className="rounded-card bg-danger/10 px-4 py-3 text-body text-danger">{error}</p> : null}
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
              <label className="flex min-w-0 items-center gap-2 text-caption font-medium text-ink-3">Etapa
                <select aria-label="Mover para etapa" value={stageDraft === 'WON' ? '' : stageDraft} disabled={saving} onChange={(event) => chooseStage(event.target.value as Stage)} className="min-h-tap min-w-0 rounded-full bg-brand-soft pl-4 pr-2 text-base font-semibold text-brand-ink md:text-body">
                  {lead.stage === 'WON' ? <option value="" disabled>Ganho — escolha uma etapa para reabrir</option> : null}
                  {stageChoices.map((choice) => <option key={choice.stage} value={choice.stage}>{choice.label}</option>)}
                  <option value="DISCARDED">{lead.stage === 'DISCARDED' ? stageLabels.DISCARDED : 'Descartar (lixeira)'}</option>
                </select>
              </label>
              {stage === 'FOLLOW_UP' && headerFollowUpOrigin ? <p className="text-caption text-ink-3">Veio de {stageLabels[normalizeFunnelStage(headerFollowUpOrigin)]}</p> : null}
              {stage === 'DISCARDED' && discard ? <p className="text-caption text-ink-3 [overflow-wrap:anywhere]">Motivo: {discardReasonText(discard)}</p> : null}
              {lead.stage !== 'WON' && lead.stage !== 'DISCARDED' ? <button type="button" onClick={makeProposal} className={buttonClass('secondary', 'flex-1 basis-40 sm:ml-auto sm:flex-none')}><FileTextIcon size={18} aria-hidden="true" />Fazer proposta</button> : null}
            </div>
            {stageChanged && stageDraft !== 'WON' && !saving && (stageDraft === 'MEETING' || stage === 'WON') ? <div className={sectionBody}>
              {stage === 'WON' ? <p className="text-body text-ink-2">Reabrir o negócio reverte a venda registrada.</p> : null}
              {stageDraft === 'MEETING' ? meetingField : null}
              <div className="grid grid-cols-2 gap-2">
                <Button onClick={() => setStageDraft(stage)}>Cancelar</Button>
                <Button variant="primary" onClick={() => void saveStageChange(lead.id)}>{stage === 'WON' ? 'Reabrir negócio' : 'Mover para Reunião'}</Button>
              </div>
            </div> : null}
            {contacts.length ? <nav aria-label="Contato" className="grid grid-cols-[repeat(auto-fit,minmax(4rem,1fr))] gap-2">
              {contacts.map(({ kind, label, title, href, Icon }, index) => <a key={kind} href={href} aria-label={title} target={kind === 'phone' ? undefined : '_blank'} rel="noreferrer" {...(kind === 'phone' || kind === 'whatsapp' ? contactProps(name, { leadId: lead.id }) : {})} className={`flex min-h-16 min-w-0 flex-col items-center justify-center gap-1 rounded-control text-caption font-semibold ${index === 0 ? 'bg-brand text-on-brand hover:bg-brand-hover' : 'bg-surface-1 text-brand-ink hover:bg-surface-2'}`}>
                <Icon size={22} aria-hidden="true" />{label}
              </a>)}
            </nav> : <p className="text-caption text-ink-3">Sem contato publicado.</p>}
            {toWhatsAppHref(lead.whatsapp) ?? phoneToWhatsAppHref(lead.phone) ? <MessageComposer key={lead.id} leadId={lead.id} companyName={name} whatsapp={lead.whatsapp} phone={lead.phone} closed={lead.stage === 'WON' || lead.stage === 'DISCARDED'} /> : null}
            <div className="flex items-center gap-3 rounded-card bg-surface-1 py-2.5 pl-4 pr-2.5">
              <div className="min-w-0 flex-1">
                <p className="text-caption text-ink-3">Próxima ação</p>
                {nextAction
                  ? <p className={`text-body font-semibold [overflow-wrap:anywhere] ${late ? 'text-danger' : 'text-ink'}`}>{nextAction.label}<span suppressHydrationWarning className="block text-caption font-normal">{nextActionLabel(new Date(nextAction.at))}{late ? ' · atrasada' : ''}{nextOwner ? ` · ${nextOwner}` : ''}</span></p>
                  : <p className="text-body text-ink-4">Sem próxima ação</p>}
              </div>
              <button data-testid="lead-create-crm-task" data-lead-id={lead.id} type="button" aria-expanded={taskFormOpen} disabled={saving} onClick={() => { setError(null); setTaskFormOpen((open) => !open); }} className={buttonClass('secondary', 'shrink-0')}>{taskFormOpen ? 'Fechar' : 'Criar ação'}</button>
            </div>
            {taskFormOpen ? <CrmTaskForm
              leads={[{ id: lead.id, name: lead.name }]}
              members={members}
              currentMemberId={currentMemberId}
              initialLeadId={lead.id}
              titled={false}
              onCancel={() => setTaskFormOpen(false)}
              onSaved={() => void refreshAfterTaskSave()}
            /> : null}
          </div>
          <nav aria-label="Seções da ficha" className="sticky top-0 z-10 -mx-4 mb-4 mt-3 bg-canvas px-4 py-2 md:-mx-6 md:px-6">
            <div className="flex rounded-control bg-surface-2 p-0.5">
              {tabs.map(([tab, label]) => <button key={tab} type="button" aria-pressed={activeTab === tab} onClick={() => setActiveTab(tab)} className={`min-h-tap flex-auto whitespace-nowrap rounded-[calc(var(--radius-control)-2px)] px-1 text-caption font-semibold sm:text-body ${activeTab === tab ? 'bg-surface-3 text-ink shadow-raised' : 'text-ink-3 hover:text-ink'}`}>{label}</button>)}
            </div>
          </nav>
          {loadingDetails ? <p role="status" className="grid min-h-48 place-items-center text-body text-ink-3">Carregando detalhes da empresa…</p>
            : detailLoadError ? <div className="grid min-h-48 content-center justify-items-center gap-3"><p role="alert" className="text-body text-danger">{detailLoadError}</p><Button onClick={() => setReloadAttempt((attempt) => attempt + 1)}>Tentar novamente</Button></div>
              : activeTab === 'SUMMARY' ? renderSummary()
                : activeTab === 'SALE' ? renderSale()
                  : activeTab === 'HISTORY' ? renderHistory()
                    : activeTab === 'PROPOSAL' ? <LeadProposalsPanel leadId={lead.id} services={services} contact={{ name, whatsapp: toWhatsAppHref(lead.whatsapp) ?? phoneToWhatsAppHref(lead.phone) }} closed={lead.stage === 'WON' || lead.stage === 'DISCARDED'} startRequested={proposalRequested} onStarted={() => setProposalRequested(false)} />
                      : <LeadCadencePanel leadId={lead.id} />}
        </div>
        <div data-toast-slot className="shrink-0 px-3" />
      </div>
      {confirmingReturn ? <div className="absolute inset-0 z-20 grid place-items-center bg-scrim p-4">
        <section role="alertdialog" aria-modal="true" aria-labelledby="return-confirm-title" aria-describedby="return-confirm-description" className="material-sheet w-full max-w-md rounded-sheet p-5 text-ink shadow-float">
          <TrashIcon size={28} aria-hidden="true" className="mb-3 text-danger" />
          <h3 id="return-confirm-title" className="text-headline font-semibold">Devolver empresa para pesquisa?</h3>
          <p id="return-confirm-description" className="mt-2 text-body text-ink-3 [overflow-wrap:anywhere]">O registro de {name} e todo o histórico desta abordagem serão apagados. A empresa poderá aparecer novamente na pesquisa.</p>
          {error ? <p role="alert" className="mt-3 text-body text-danger">{error}</p> : null}
          <div className="mt-5 grid gap-2 sm:grid-cols-2">
            <button ref={confirmCancelRef} type="button" disabled={saving} onClick={() => { setConfirmingReturn(false); setError(null); }} className={buttonClass('secondary')}>Cancelar</button>
            <Button variant="danger" disabled={saving} onClick={() => void restoreToResearch(lead.id)}>{saving ? 'Devolvendo…' : 'Confirmar devolução'}</Button>
          </div>
        </section>
      </div> : null}
    </div>
  </dialog>;
}

function contactLinks(lead: CrmLead) {
  const links: { kind: string; label: string; title: string; href: string; Icon: typeof PhoneIcon }[] = [];
  const whatsappHref = toWhatsAppHref(lead.whatsapp);
  if (whatsappHref) links.push({ kind: 'whatsapp', label: 'WhatsApp', title: 'WhatsApp publicado', href: whatsappHref, Icon: WhatsappLogoIcon });
  const phone = normalizePublishedPhone(lead.phone);
  if (phone) links.push({ kind: 'phone', label: 'Ligar', title: 'Ligar', href: `tel:${phone}`, Icon: PhoneIcon });
  if (lead.instagram) {
    const handle = lead.instagram.trim().replace(/^https?:\/\/(www\.)?instagram\.com\//i, '').replace(/^(www\.)?instagram\.com\//i, '').replace(/^@/, '').split(/[/?#]/)[0];
    if (/^[\w.]+$/.test(handle)) links.push({ kind: 'instagram', label: 'Instagram', title: 'Instagram', href: `https://www.instagram.com/${handle}/`, Icon: InstagramLogoIcon });
  }
  if (lead.website) {
    try {
      const url = new URL(/^https?:\/\//i.test(lead.website) ? lead.website : `https://${lead.website}`);
      if (['https:', 'http:'].includes(url.protocol)) links.push({ kind: 'site', label: 'Site', title: 'Site', href: url.toString(), Icon: GlobeIcon });
    } catch { /* Invalid source URLs are not actionable links. */ }
  }
  const mapsUrl = googleMapsSearchUrl({ name: lead.name, address: lead.address, category: lead.category, latitude: lead.latitude, longitude: lead.longitude });
  if (mapsUrl) links.push({ kind: 'maps', label: 'Maps', title: 'Google Maps', href: mapsUrl, Icon: MapPinIcon });
  return links;
}
