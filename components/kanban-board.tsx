'use client';

import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent } from 'react';
import { useRouter } from 'next/navigation';
import { AnimatePresence } from 'motion/react';
import type { LeadStage } from '@prisma/client';
import { FunnelSimpleIcon, TrashIcon, XIcon } from '@phosphor-icons/react';
import { mainFunnelStages, normalizeFunnelStage, stageLabels, type FunnelStage } from '@/lib/funnel';
import { LeadDetailModal } from './lead-detail-modal';
import { ExportMenu } from './export-menu';
import { provideExportFilters } from '@/lib/export-request';
import { displayCompanyName } from '@/lib/display-name';
import { visibleLeads } from '@/lib/kanban-visible-leads';
import type { CommercialServiceOption } from '@/lib/commercial-ui';
import { searchCrmLeads } from '@/lib/crm-search';
import { filterCrmBoardLeads, sortCrmBoardLeads, type CrmBoardFilter, type CrmBoardSort } from '@/lib/crm-board-view';
import { planMove } from '@/lib/crm-move';
import { ActiveClients } from './active-clients';
import { CrmActionQueue } from './crm-action-queue';
import type { CrmTaskFormMember } from './crm-task-form';
import { FunnelCard } from './funnel-card';
import { useCardDrag } from './use-card-drag';
import { Button, fieldClass } from './ui';
import { Menu, type MenuItem } from './ui/menu';
import { useToast } from './ui/toast';
import { DiscardReasonSheet } from './discard-reason-sheet';
import type { Discard } from '@/lib/discard-reasons';
import type { CardValue } from '@/lib/crm-card';

export type CrmLead = {
  id: string;
  name: string | null;
  phone: string | null;
  website: string | null;
  instagram: string | null;
  whatsapp: string | null;
  address: string | null;
  category: string | null;
  osmId: string;
  latitude: number | null;
  longitude: number | null;
  stage: LeadStage;
  version?: number;
  stageEnteredAt?: string;
  lastMeaningfulInteractionAt?: string | null;
  nextActionAt?: string | null;
  meetingAt?: string | null;
  postFollowUpAt?: string | null;
  discardedAt?: string | null;
  followUpOriginStage?: LeadStage | null;
  saleValue: string | null;
  mrr: string | null;
  wonAt?: string | null;
  discard?: Discard | null;
  activities: { id: string; type: string; actorId: string; actorName?: string | null; discardReason?: string | null; discardNote?: string | null; note: string; channel: string | null; createdAt: string; origin?: 'HUMAN' | 'AGENT' | 'SYSTEM' }[];
  followUps: { id: string; dueDate: string; state: string; returnStage?: LeadStage | null }[];
  detailsLoaded?: boolean;
  nextAction?: { label: string; at: string; ownerId: string | null; done?: boolean } | null;
  cardValue?: CardValue | null;
};


/** Won deals are clients, listed in their own tab. */
const boardStages = mainFunnelStages.filter((stage) => stage !== 'WON');

const views = [
  { view: 'FUNNEL', id: 'funnel', label: 'Funil' },
  { view: 'ACTIONS', id: 'actions', label: 'Ações' },
  { view: 'CLIENTS', id: 'clients', label: 'Clientes ativos' }
] as const;
type View = typeof views[number]['view'];

const filters: { value: CrmBoardFilter; label: string }[] = [
  { value: 'all', label: 'Todas' },
  { value: 'with-next-action', label: 'Com próxima ação' },
  { value: 'without-next-action', label: 'Sem próxima ação' },
  { value: 'has-contact', label: 'Com telefone ou WhatsApp' },
  { value: 'proposals-without-next-action', label: 'Propostas sem retorno' }
];
const sorts: { value: CrmBoardSort; label: string }[] = [
  { value: 'current', label: 'Ordem atual' },
  { value: 'next-action', label: 'Próxima ação' },
  { value: 'oldest-stage', label: 'Há mais tempo na etapa' },
  { value: 'sale-value', label: 'Maior valor de venda' },
  { value: 'name', label: 'Nome A–Z' }
];

/** Where a card was released without having a column of its own on screen. */
const dropBar: { stage: FunnelStage; label: string }[] = [
  { stage: 'WON', label: 'Ganho' },
  { stage: 'NO_RESPONSE', label: 'Sem resposta' },
  { stage: 'DISCARDED', label: 'Descartar' }
];

/** A stage shown before the server's list caught up. `base` is what that list said at the time. */
type Override = { stage: LeadStage; stageEnteredAt?: string; base?: string };

const stageName = (stage: string) => stageLabels[normalizeFunnelStage(stage)];

export function KanbanBoard({ leads, focusedLeadId, focusedProposal = false, services, followUpDelayDays, boardVersion = '', members = [], currentMemberId, canDelete = true, expectedClients = 0 }: { leads: CrmLead[]; focusedLeadId?: string; focusedProposal?: boolean; services: CommercialServiceOption[]; followUpDelayDays: number; boardVersion?: string; members?: CrmTaskFormMember[]; currentMemberId?: string | null; canDelete?: boolean; expectedClients?: number }) {
  const router = useRouter();
  const notify = useToast();
  const [selectedLeadId, setSelectedLeadId] = useState<string | null>(focusedLeadId ?? null);
  const [intent, setIntent] = useState<'SALE' | 'MEETING' | undefined>();
  const [stageOverrides, setStageOverrides] = useState<Record<string, Override>>({});
  const [pendingStageIds, setPendingStageIds] = useState<string[]>([]);
  const [removedIds, setRemovedIds] = useState<string[]>([]);
  const [searchQuery, setSearchQuery] = useState('');
  const [clientQuery, setClientQuery] = useState('');
  const [sortOrder, setSortOrder] = useState<CrmBoardSort>('current');
  const [boardFilter, setBoardFilter] = useState<CrmBoardFilter>('all');
  const [activeView, setActiveView] = useState<View>('FUNNEL');
  const [clientNotice, setClientNotice] = useState('');
  const [moveError, setMoveError] = useState('');
  /** A discard waiting for its reason; `from` is the company as the card window knows it. */
  const [discarding, setDiscarding] = useState<{ lead: CrmLead; fromWindow: boolean } | null>(null);
  const [confirmingTrash, setConfirmingTrash] = useState(false);
  const [emptyTrashBusy, setEmptyTrashBusy] = useState(false);
  const [emptyTrashError, setEmptyTrashError] = useState<string | null>(null);
  const [emptyTrashNotice, setEmptyTrashNotice] = useState<string | null>(null);
  const focusAfterMove = useRef<string | null>(null);
  // Kept mounted once used, so that closing it hands the focus back.
  const askedReason = useRef(false);
  const errorBox = useRef<HTMLDivElement>(null);
  const tabs = useRef<Array<HTMLButtonElement | null>>([]);
  const pageWasSuspended = useRef(false);
  const boardVersionRef = useRef(boardVersion);
  useEffect(() => { boardVersionRef.current = boardVersion; }, [boardVersion]);
  useEffect(() => { setIntent(undefined); setSelectedLeadId(focusedLeadId ?? null); }, [focusedLeadId]);
  const [proposalRequest, setProposalRequest] = useState(focusedProposal);
  useEffect(() => { if (focusedProposal) setProposalRequest(true); }, [focusedProposal, focusedLeadId]);
  useEffect(() => {
    // The search window asks for a record without leaving this screen.
    const openCompany = (event: Event) => {
      const { id, proposal } = (event as CustomEvent<{ id: string; proposal?: boolean }>).detail;
      if (!leads.some((lead) => lead.id === id)) return;
      event.preventDefault();
      // What a move asked for belongs to that company, not to the one opened now.
      setIntent(undefined);
      setSelectedLeadId(id);
      if (proposal) setProposalRequest(true);
    };
    window.addEventListener('atelier:open-company', openCompany);
    return () => window.removeEventListener('atelier:open-company', openCompany);
  }, [leads]);
  useEffect(() => {
    let stopped = false;
    async function checkForSharedChanges() {
      if (document.visibilityState !== 'visible') return;
      try {
        const response = await fetch('/api/crm/board-version', { cache: 'no-store' });
        if (!response.ok) return;
        const payload = await response.json() as { version?: unknown };
        if (stopped || typeof payload.version !== 'string' || payload.version === boardVersionRef.current) return;
        boardVersionRef.current = payload.version;
        router.refresh();
      } catch {
        // A temporary polling failure must not block CRM use; the next poll retries.
      }
    }

    const intervalId = window.setInterval(() => void checkForSharedChanges(), 12_000);
    document.addEventListener('visibilitychange', checkForSharedChanges);
    return () => {
      stopped = true;
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', checkForSharedChanges);
    };
  }, [router]);
  useEffect(() => {
    // An override is retired once the refreshed list moved on from what it said when it was made.
    setStageOverrides((previous) => {
      const kept = Object.entries(previous).filter(([id, override]) => {
        const lead = leads.find((item) => item.id === id);
        return lead && lead.stageEnteredAt === override.base && normalizeFunnelStage(lead.stage) !== normalizeFunnelStage(override.stage);
      });
      return kept.length === Object.keys(previous).length ? previous : Object.fromEntries(kept);
    });
  }, [leads, stageOverrides]);
  useEffect(() => {
    function refreshAfterResume() {
      if (document.visibilityState === 'hidden') {
        pageWasSuspended.current = true;
      } else if (pageWasSuspended.current) {
        pageWasSuspended.current = false;
        router.refresh();
      }
    }

    function handlePageHide() {
      pageWasSuspended.current = true;
    }

    function handlePageShow(event: PageTransitionEvent) {
      if (event.persisted && pageWasSuspended.current) {
        pageWasSuspended.current = false;
        router.refresh();
      }
    }

    document.addEventListener('visibilitychange', refreshAfterResume);
    window.addEventListener('pagehide', handlePageHide);
    window.addEventListener('pageshow', handlePageShow);
    return () => {
      document.removeEventListener('visibilitychange', refreshAfterResume);
      window.removeEventListener('pagehide', handlePageHide);
      window.removeEventListener('pageshow', handlePageShow);
    };
  }, [router]);
  const currentLeads = useMemo(() => visibleLeads(leads, removedIds).map((lead) => {
    const override = stageOverrides[lead.id];
    return override ? { ...lead, stage: override.stage, stageEnteredAt: override.stageEnteredAt ?? lead.stageEnteredAt } : lead;
  }), [leads, removedIds, stageOverrides]);
  const filteredLeads = useMemo(() => {
    const leadsWithPendingStages = currentLeads;
    return filterCrmBoardLeads(searchCrmLeads(leadsWithPendingStages, searchQuery), boardFilter);
  }, [currentLeads, searchQuery, boardFilter]);
  const columns = useMemo(() => {
    const byStage = new Map<FunnelStage, CrmLead[]>();
    for (const lead of sortCrmBoardLeads(filteredLeads, sortOrder)) {
      const stage = normalizeFunnelStage(lead.stage);
      byStage.set(stage, [...(byStage.get(stage) ?? []), lead]);
    }
    return byStage;
  }, [filteredLeads, sortOrder]);
  // Days and lateness are measured from when the list was last received.
  const now = useMemo(() => Date.now(), [leads]);
  const memberNames = useMemo(() => new Map(members.map((member) => [member.id, member.name])), [members]);
  const hasSearch = Boolean(searchQuery.trim());
  const trashedLeads = currentLeads.filter((lead) => lead.stage === 'DISCARDED');
  const activeClients = currentLeads.filter((lead) => lead.stage === 'WON');
  const selectedLead = currentLeads.find((lead) => lead.id === selectedLeadId);
  const selectedFollowUpOrigin = selectedLead?.followUpOriginStage ?? selectedLead?.followUps.find((item) => item.state === 'PENDING')?.returnStage ?? null;

  // The spreadsheet carries what this screen is showing; the task list has no filter of companies.
  const shown = useRef<Record<string, unknown>>({});
  shown.current = activeView === 'CLIENTS' ? { view: 'clients', query: clientQuery }
    : activeView === 'FUNNEL' ? { view: 'funnel', query: searchQuery, filter: boardFilter, sort: sortOrder } : {};
  useEffect(() => provideExportFilters('companies', () => shown.current), []);

  // The cards are memoised: their callbacks read the current list from here instead of changing.
  const latest = useRef({ leads, currentLeads, pendingStageIds });
  latest.current = { leads, currentLeads, pendingStageIds };

  const override = (id: string, next: Override | null) => setStageOverrides((previous) => {
    const rest = { ...previous };
    delete rest[id];
    return next ? { ...rest, [id]: { base: latest.current.leads.find((lead) => lead.id === id)?.stageEnteredAt, ...next } } : rest;
  });
  const setPending = (id: string, pending: boolean) => setPendingStageIds((previous) => [...previous.filter((item) => item !== id), ...(pending ? [id] : [])]);

  /** Sends a change of stage; answers with the server's company, or with what to tell the person. */
  async function send(url: string, method: 'PATCH' | 'POST', body: unknown, name: string): Promise<{ lead: CrmLead; undo?: string } | string> {
    try {
      const response = await fetch(url, { method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
      const payload = await response.json() as { code?: string; currentStage?: string; error?: string; lead?: CrmLead; undo?: string };
      if (response.ok && payload.lead) return { lead: payload.lead, undo: payload.undo };
      if (payload.code === 'STAGE_CONFLICT' && payload.currentStage) return `Outra pessoa já mudou ${name}: ela está em ${stageName(payload.currentStage)}.`;
      return payload.error ?? `Não consegui mover ${name}.`;
    } catch {
      return `Sem conexão: não consegui mover ${name}.`;
    }
  }

  async function undoMove(lead: CrmLead, moved: CrmLead, token: string) {
    const name = displayCompanyName(lead.name);
    override(lead.id, { stage: lead.stage, stageEnteredAt: lead.stageEnteredAt });
    setPending(lead.id, true);
    const result = await send(`/api/leads/${encodeURIComponent(lead.id)}/undo-move`, 'POST', { token }, name);
    setPending(lead.id, false);
    if (typeof result === 'string') {
      override(lead.id, { stage: moved.stage, stageEnteredAt: moved.stageEnteredAt });
      setMoveError(result);
    } else {
      override(lead.id, { stage: result.lead.stage, stageEnteredAt: result.lead.stageEnteredAt });
      notify({ message: `${name} voltou para ${stageName(result.lead.stage)}.` });
    }
    router.refresh();
  }

  /**
   * `from` is given by the company window, which then shows what went wrong itself. A discard first asks
   * for its reason.
   */
  async function move(id: string, target: FunnelStage, from?: CrmLead, discard?: Discard): Promise<string | null> {
    const lead = from ?? latest.current.currentLeads.find((item) => item.id === id);
    if (!lead || latest.current.pendingStageIds.includes(id)) return null;
    const plan = planMove(lead.stage, target);
    if (plan === 'none') return null;
    setMoveError('');
    if (!from && plan !== 'move') {
      // The card stays where it is until the person saves; closing the company card gives it back.
      setIntent(plan === 'sale' ? 'SALE' : 'MEETING');
      setSelectedLeadId(id);
      return null;
    }
    if (target === 'DISCARDED' && !discard) {
      askedReason.current = true;
      setDiscarding({ lead, fromWindow: Boolean(from) });
      return null;
    }
    const name = displayCompanyName(lead.name);
    if (!from) focusAfterMove.current = id;
    override(id, { stage: target, stageEnteredAt: new Date().toISOString() });
    setPending(id, true);
    const result = await send(`/api/leads/${encodeURIComponent(id)}`, 'PATCH', { stage: target, expectedStage: lead.stage, expectedStageEnteredAt: lead.stageEnteredAt, ...(discard ? { discardReason: discard.reason, ...(discard.note ? { discardNote: discard.note } : {}) } : {}) }, name);
    setPending(id, false);
    if (typeof result === 'string') {
      override(id, null);
      if (!from) setMoveError(`${result} O cartão voltou.`);
    } else {
      override(id, { stage: result.lead.stage, stageEnteredAt: result.lead.stageEnteredAt });
      const token = result.undo;
      notify({
        message: `${name} foi para ${target === 'DISCARDED' ? 'a Lixeira' : stageName(target)}.`,
        onUndo: token ? () => void undoMove(lead, result.lead, token) : undefined
      });
    }
    router.refresh();
    return typeof result === 'string' ? result : null;
  }

  async function chooseReason(discard: Discard) {
    const pending = discarding!;
    setDiscarding(null);
    // Concluded in one tap: the company window goes away with the company.
    if (pending.fromWindow) setSelectedLeadId(null);
    const problem = await move(pending.lead.id, 'DISCARDED', pending.fromWindow ? pending.lead : undefined, discard);
    if (problem && pending.fromWindow) setMoveError(`${problem} O cartão voltou.`);
  }

  // The explanation may be out of sight when the card was far down the page.
  useEffect(() => { if (moveError) errorBox.current?.scrollIntoView({ block: 'nearest' }); }, [moveError]);

  const moveRef = useRef(move);
  moveRef.current = move;
  const moveCard = useCallback((id: string, stage: FunnelStage) => void moveRef.current(id, stage), []);
  const { root, scroller, draggingId, onPointerDown, swallowClick } = useCardDrag((id, stage) => moveCard(id, stage as FunnelStage));
  const openLead = useCallback((id: string) => {
    if (swallowClick.current) return;
    setIntent(undefined);
    setSelectedLeadId(id);
  }, [swallowClick]);
  const draggingName = draggingId ? displayCompanyName(currentLeads.find((lead) => lead.id === draggingId)?.name ?? null) : '';

  // A card moved by keyboard is a new element in another column: hand the focus back to it.
  useEffect(() => {
    const id = focusAfterMove.current;
    if (!id || (document.activeElement && document.activeElement !== document.body)) return;
    focusAfterMove.current = null;
    root.current?.querySelector<HTMLElement>(`[data-card="${CSS.escape(id)}"] [data-no-drag] button`)?.focus({ preventScroll: true });
  }, [stageOverrides, root]);

  async function emptyTrash() {
    setEmptyTrashBusy(true);
    setEmptyTrashError(null);
    try {
      const response = await fetch('/api/leads/trash', { method: 'DELETE' });
      const payload = await response.json() as { error?: string; deletedCount?: number };
      if (!response.ok || typeof payload.deletedCount !== 'number') {
        throw new Error(payload.error ?? 'Não foi possível esvaziar a lixeira.');
      }
      setRemovedIds((previous) => [...new Set([...previous, ...trashedLeads.map(({ id }) => id)])]);
      setConfirmingTrash(false);
      setEmptyTrashNotice(`${payload.deletedCount} ${payload.deletedCount === 1 ? 'empresa removida' : 'empresas removidas'} permanentemente.`);
      router.refresh();
    } catch (requestError) {
      setEmptyTrashError(requestError instanceof Error ? requestError.message : 'Não foi possível esvaziar a lixeira.');
    } finally {
      setEmptyTrashBusy(false);
    }
  }

  function selectView(view: View) {
    if (view === 'CLIENTS') setClientNotice('');
    // Tasks created in the queue change what the cards say.
    if (view === 'FUNNEL' && activeView === 'ACTIONS') router.refresh();
    setActiveView(view);
  }

  function handleTabKey(event: KeyboardEvent, index: number) {
    const step = { ArrowRight: 1, ArrowLeft: -1 }[event.key];
    if (!step) return;
    event.preventDefault();
    const next = (index + step + views.length) % views.length;
    selectView(views[next].view);
    tabs.current[next]?.focus();
  }

  const menuItems: MenuItem[] = [
    ...filters.map((filter, index) => ({ label: filter.label, heading: index === 0 ? 'Mostrar' : undefined, checked: boardFilter === filter.value, onSelect: () => setBoardFilter(filter.value) })),
    ...sorts.map((sort, index) => ({ label: sort.label, heading: index === 0 ? 'Ordenar por' : undefined, checked: sortOrder === sort.value, onSelect: () => setSortOrder(sort.value) }))
  ];

  function goTo(stage: FunnelStage) {
    const target = root.current?.querySelector(`[data-column="${stage}"]`);
    const smooth = !window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    target?.scrollIntoView({ inline: 'start', block: 'nearest', behavior: smooth ? 'smooth' : 'auto' });
  }

  function renderCards(stage: FunnelStage) {
    const stageLeads = columns.get(stage) ?? [];
    if (!stageLeads.length) {
      const empty = hasSearch ? 'Nenhum resultado nesta etapa' : boardFilter !== 'all' ? 'Nada neste filtro' : 'Nenhuma empresa';
      return <p className="px-3 py-6 text-center text-caption text-ink-4">{empty}</p>;
    }
    return stageLeads.map((lead) => <FunnelCard
      key={lead.id}
      lead={lead}
      ownerName={ownerName(lead)}
      now={now}
      pending={pendingStageIds.includes(lead.id)}
      onOpen={openLead}
      onMove={moveCard}
      onPointerDown={onPointerDown}
    />);
  }

  function ownerName(lead: CrmLead) {
    const id = lead.nextAction?.ownerId;
    if (!id) return null;
    return memberNames.get(id) ?? (id === '__team__' ? 'Equipe' : 'Fora da equipe');
  }

  const count = (stage: FunnelStage) => columns.get(stage)?.length ?? 0;
  const columnClass = 'rounded-card p-1 transition-colors data-[over=true]:bg-brand-soft data-[over=true]:outline-2 data-[over=true]:outline-dashed data-[over=true]:outline-brand-ink';

  function renderHeader(stage: FunnelStage, title: string, sticky = false) {
    return <header className={`flex items-baseline justify-between gap-2 px-2 py-2 ${sticky ? '@[60rem]:sticky @[60rem]:top-0 @[60rem]:z-10 @[60rem]:bg-canvas' : ''}`}>
      <h2 className="text-body font-semibold text-ink">{title}</h2>
      <span className="text-caption tabular-nums text-ink-3">{count(stage)}</span>
    </header>;
  }

  return <div ref={root} className="@container space-y-4" onClickCapture={(event) => { if (swallowClick.current) { event.preventDefault(); event.stopPropagation(); } }}>
    {moveError ? <div ref={errorBox} role="alert" className="flex items-center gap-2 rounded-card bg-danger/10 py-1.5 pl-4 pr-1.5 text-body text-danger">
      <span className="min-w-0 flex-1">{moveError}</span>
      <button type="button" aria-label="Fechar aviso" onClick={() => setMoveError('')} className="flex size-tap shrink-0 items-center justify-center rounded-full text-ink-3 hover:bg-surface-3"><XIcon size={18} aria-hidden="true" /></button>
    </div> : null}
    <div className="flex items-center gap-2">
    <div role="tablist" aria-label="Visões do funil" className="flex w-full min-w-0 max-w-md flex-wrap rounded-control bg-surface-2 p-0.5">
      {views.map(({ view, id, label }, index) => <button key={view} ref={(element) => { tabs.current[index] = element; }} id={`crm-${id}-tab`} type="button" role="tab" aria-selected={activeView === view} aria-controls={`crm-${id}-panel`} tabIndex={activeView === view ? 0 : -1} onClick={() => selectView(view)} onKeyDown={(event) => handleTabKey(event, index)} className={`min-h-tap flex-auto rounded-[calc(var(--radius-control)-2px)] px-3 text-body desk:min-h-9 ${activeView === view ? 'bg-surface-3 font-semibold text-ink shadow-raised' : 'text-ink-3 hover:text-ink'}`}>
        {label}
        {view === 'CLIENTS' ? <span className="tabular-nums text-brand-ink"> {expectedClients > activeClients.length ? `${activeClients.length}/${expectedClients}` : activeClients.length}</span> : null}
      </button>)}
    </div>
    <div className="ml-auto"><ExportMenu kind="companies" label="Mais ações do funil" /></div>
    </div>
    {clientNotice ? <p role="status" className="rounded-card bg-brand-soft px-4 py-3 text-body text-ink">{clientNotice}</p> : null}
    {activeView === 'CLIENTS' ? <div id="crm-clients-panel" role="tabpanel" aria-labelledby="crm-clients-tab">
      <ActiveClients clients={activeClients} expected={expectedClients} onOpen={openLead} query={clientQuery} onQuery={setClientQuery} />
    </div> : activeView === 'ACTIONS' ? <div id="crm-actions-panel" role="tabpanel" aria-labelledby="crm-actions-tab">
      <CrmActionQueue leads={leads.map(({ id, name }) => ({ id, name }))} revision={leads.map(({ version, nextAction }) => `${version}:${nextAction?.at}:${nextAction?.label}`).join()} members={members} currentMemberId={currentMemberId} onOpenLead={openLead} />
    </div> : <div id="crm-funnel-panel" role="tabpanel" aria-labelledby="crm-funnel-tab" className="space-y-3">
    <div className="flex items-center gap-2">
      <input
        type="search"
        aria-label="Buscar empresas no funil"
        placeholder="Buscar empresa"
        value={searchQuery}
        onChange={(event) => setSearchQuery(event.target.value)}
        className={`${fieldClass} max-w-md`}
      />
      <div className="rounded-full bg-surface-2">
        <Menu label="Filtrar e ordenar" items={menuItems} icon={<FunnelSimpleIcon size={22} weight={boardFilter !== 'all' || sortOrder !== 'current' ? 'fill' : 'regular'} aria-hidden="true" />} />
      </div>
    </div>
    {hasSearch || boardFilter !== 'all' || sortOrder !== 'current' ? <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-caption text-ink-3">
      {hasSearch ? <><p role="status">{filteredLeads.length} {filteredLeads.length === 1 ? 'empresa encontrada' : 'empresas encontradas'}</p><Button variant="quiet" onClick={() => setSearchQuery('')}>Limpar busca</Button></> : null}
      {boardFilter !== 'all' ? <Button variant="quiet" onClick={() => setBoardFilter('all')}>{filters.find((item) => item.value === boardFilter)!.label}<XIcon size={14} aria-label="remover filtro" /></Button> : null}
      {sortOrder !== 'current' ? <Button variant="quiet" onClick={() => setSortOrder('current')}>Ordem: {sorts.find((item) => item.value === sortOrder)!.label}<XIcon size={14} aria-label="remover ordem" /></Button> : null}
    </div> : null}
    <nav aria-label="Ir para uma etapa" className="-mx-page flex gap-2 overflow-x-auto px-page [scrollbar-width:none] @[60rem]:hidden">
      {[...boardStages, 'NO_RESPONSE' as const, 'DISCARDED' as const].map((stage) => <Button key={stage} className="shrink-0 rounded-full" onClick={() => goTo(stage)}>
        {stage === 'DISCARDED' ? 'Lixeira' : stageLabels[stage]} <span className="font-normal tabular-nums text-ink-3">{count(stage)}</span>
      </Button>)}
    </nav>
    <div ref={scroller} data-testid="crm-funnel-scroller" role="region" aria-label="Funil" tabIndex={0} className="-mx-page snap-x snap-proximity scroll-px-page overflow-x-auto px-page pb-2 data-[dragging=true]:snap-none @[60rem]:mx-0 @[60rem]:overflow-visible @[60rem]:px-0">
      <div className="flex min-w-max items-stretch gap-2 @[60rem]:grid @[60rem]:min-w-0 @[60rem]:grid-cols-6">
        {boardStages.map((stage) => <section key={stage} aria-label={stageLabels[stage]} data-column={stage} data-drop-stage={stage} className={`flex w-[min(17rem,80vw)] shrink-0 snap-start flex-col @[60rem]:w-auto @[60rem]:min-w-0 ${columnClass}`}>
          {renderHeader(stage, stageLabels[stage], true)}
          <div data-testid="crm-stage-lead-list" className="grid content-start gap-2">{renderCards(stage)}</div>
        </section>)}
      </div>
    </div>
    <div className="space-y-section pt-4">
      <section aria-label="Sem resposta" data-column="NO_RESPONSE" data-drop-stage="NO_RESPONSE" className={columnClass}>
        {renderHeader('NO_RESPONSE', 'Sem resposta')}
        <div className="grid items-start gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">{renderCards('NO_RESPONSE')}</div>
      </section>
      <section aria-label="Lixeira" data-column="DISCARDED" data-drop-stage="DISCARDED" className={columnClass}>
        {renderHeader('DISCARDED', 'Lixeira')}
        <div className="flex flex-wrap items-center justify-between gap-2 px-2 pb-2">
          <p className="max-w-xl text-caption text-ink-3">Empresas descartadas ficam guardadas aqui, com o histórico preservado, sem voltar para a pesquisa.</p>
          {canDelete && trashedLeads.length ? <Button className="text-danger" onClick={() => { setEmptyTrashError(null); setConfirmingTrash(true); }}><TrashIcon size={16} aria-hidden="true" />Esvaziar lixeira</Button> : null}
        </div>
        {emptyTrashNotice ? <p role="status" className="px-2 pb-2 text-body text-ink-2">{emptyTrashNotice}</p> : null}
        <div className="grid items-start gap-2 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">{renderCards('DISCARDED')}</div>
      </section>
      {confirmingTrash ? <EmptyTrashConfirmation count={trashedLeads.length} busy={emptyTrashBusy} error={emptyTrashError} onCancel={() => setConfirmingTrash(false)} onConfirm={() => void emptyTrash()} /> : null}
    </div>
    </div>}
    {draggingId ? <div data-drop-bar className="material-sheet fixed inset-x-3 bottom-[calc(env(safe-area-inset-bottom)+6rem)] z-[55] mx-auto grid max-w-md grid-cols-3 gap-2 rounded-card p-2 shadow-float md:bottom-4">
      {dropBar.map(({ stage, label }) => <div key={stage} data-drop-stage={stage} className={`grid min-h-14 place-items-center rounded-control border border-dashed border-line px-2 text-center text-body font-semibold data-[over=true]:border-brand-ink data-[over=true]:bg-brand-soft ${stage === 'DISCARDED' ? 'text-danger' : 'text-ink'}`}>{label}</div>)}
    </div> : null}
    <p role="status" aria-live="assertive" className="sr-only">{draggingId ? `Arrastando ${draggingName}. Solte em uma etapa; a tecla Esc cancela.` : ''}</p>
    <AnimatePresence>{selectedLead ? <LeadDetailModal key={selectedLead.id} lead={{ ...selectedLead, followUpOriginStage: selectedFollowUpOrigin }} intent={intent} startProposal={proposalRequest} onProposalStarted={() => setProposalRequest(false)} services={services} followUpDelayDays={followUpDelayDays} onClose={() => { setIntent(undefined); setSelectedLeadId(null); }} onDeleted={(id) => {
      setRemovedIds((previous) => [...previous, id]);
      setSelectedLeadId(null);
      router.refresh();
    }} onStagePending={(stage) => {
      override(selectedLead.id, stage ? { stage } : null);
      setPending(selectedLead.id, Boolean(stage));
    }} onMove={(stage, from) => move(from.id, stage, from)} onUpdated={(updatedStage) => {
      setPending(selectedLead.id, false);
      if (!updatedStage) return;
      const stageChanged = normalizeFunnelStage(updatedStage) !== normalizeFunnelStage(selectedLead.stage);
      if (stageChanged) {
        setClientNotice(updatedStage === 'WON' ? `${displayCompanyName(selectedLead.name)} agora está em Clientes ativos.` : '');
        override(selectedLead.id, { stage: updatedStage });
        // A sale or a move that opened the window is done; otherwise the person stays on the company.
        if (updatedStage === 'WON' || intent) setSelectedLeadId(null);
      }
      router.refresh();
    }} members={members} currentMemberId={currentMemberId} canDelete={canDelete} /> : null}</AnimatePresence>
    {askedReason.current ? <DiscardReasonSheet name={discarding ? displayCompanyName(discarding.lead.name) : null} onClose={() => setDiscarding(null)} onChoose={(discard) => void chooseReason(discard)} /> : null}
  </div>;
}

export function EmptyTrashConfirmation({ count, busy, error, onCancel, onConfirm }: {
  count: number;
  busy: boolean;
  error: string | null;
  onCancel: () => void;
  onConfirm: () => void;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  useEffect(() => { if (!dialog.current?.open) dialog.current?.showModal(); }, []);

  return <dialog ref={dialog} data-ui="confirmation" role="alertdialog" aria-modal="true" aria-labelledby="empty-trash-title" aria-describedby="empty-trash-description" onCancel={(event) => { event.preventDefault(); if (!busy) onCancel(); }} className="material-sheet m-auto w-[min(28rem,calc(100vw-2rem))] rounded-sheet p-5 text-ink shadow-float backdrop:bg-scrim">
    <h3 id="empty-trash-title" className="text-headline font-semibold">Esvaziar lixeira?</h3>
    <p id="empty-trash-description" className="mt-2 text-body text-ink-3">Esta ação exclui permanentemente {count} {count === 1 ? 'empresa' : 'empresas'} da Lixeira. Não pode ser desfeita.</p>
    {error ? <p role="alert" className="mt-3 text-body text-danger">{error}</p> : null}
    <div className="mt-5 grid gap-2 sm:grid-cols-2">
      <Button disabled={busy} onClick={onCancel}>Cancelar</Button>
      <Button variant="danger" disabled={busy} onClick={onConfirm}>{busy ? 'Excluindo…' : 'Confirmar exclusão permanente'}</Button>
    </div>
  </dialog>;
}
