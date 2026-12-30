'use client';

import { plural } from '@/lib/labels';
import { contactSavedEvent } from '@/lib/contact-outcome';
import Link from 'next/link';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRightIcon, CalendarBlankIcon, CaretLeftIcon, CaretRightIcon, CheckCircleIcon, ClockIcon, ListBulletsIcon, PencilSimpleIcon, PlusIcon, XCircleIcon } from '@phosphor-icons/react';
import { formatCrmCalendarDayKey, getCrmCalendarDayKey, getCrmCalendarWeek, shiftCrmCalendarDayKey, type CrmCalendarDayKey } from '@/lib/crm-calendar';
import { filterAndSortCrmQueue, type CrmQueueItem, type CrmQueuePeriod, type CrmTaskPriority } from '@/lib/crm-task-queue';
import { CrmSavedViewManager } from './crm-saved-views';
import { CrmTaskForm, type CrmTaskFormItem, type CrmTaskFormLead, type CrmTaskFormMember } from './crm-task-form';

type AssignmentFilter = 'ALL' | 'MINE';
type SelectedTaskVersion = { id: string; updatedAt: string };
const maxBulkTasks = 100;
type TaskItem = CrmQueueItem & { kind: 'TASK'; taskType: NonNullable<CrmQueueItem['taskType']>; updatedAt: string };
type FollowUpItem = CrmQueueItem & { kind: 'FOLLOW_UP'; returnStage?: string | null };
type MeetingItem = CrmQueueItem & { kind: 'MEETING' };
type QueueItem = TaskItem | FollowUpItem | MeetingItem;
const kindLabel = (item: QueueItem) => item.kind === 'TASK' ? typeLabels[item.taskType] : item.kind === 'MEETING' ? 'Reunião' : 'Retorno';
type PeriodOption = { value: CrmQueuePeriod; label: string };

const periodOptions: PeriodOption[] = [
  { value: 'ALL', label: 'Todas as datas' },
  { value: 'OVERDUE', label: 'Atrasadas' },
  { value: 'TODAY', label: 'Para hoje' },
  { value: 'FUTURE', label: 'Futuras' }
];
const priorityLabels: Record<CrmTaskPriority, string> = { LOW: 'Baixa', NORMAL: 'Normal', HIGH: 'Alta' };
const typeLabels: Record<NonNullable<CrmQueueItem['taskType']>, string> = {
  WHATSAPP: 'WhatsApp', PHONE: 'Ligação', EMAIL: 'E-mail', MEETING_PREP: 'Preparar reunião', OTHER: 'Outra ação'
};
const dateTimeFormatter = new Intl.DateTimeFormat('pt-BR', {
  timeZone: 'America/Sao_Paulo', day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit'
});
const calendarTimeFormatter = new Intl.DateTimeFormat('pt-BR', {
  timeZone: 'America/Sao_Paulo', hour: '2-digit', minute: '2-digit'
});

function dateLabel(value: Date | string) {
  const date = value instanceof Date ? value : new Date(value);
  return Number.isFinite(date.valueOf()) ? dateTimeFormatter.format(date) : 'Data inválida';
}

function timeLabel(value: Date | string) {
  const date = value instanceof Date ? value : new Date(value);
  return Number.isFinite(date.valueOf()) ? calendarTimeFormatter.format(date) : '--:--';
}

function CalendarEvent({ item, compact, onOpenLead, onEditTask, onMutateTask, busyId }: {
  item: QueueItem;
  compact?: boolean;
  onOpenLead?: (leadId: string) => void;
  onEditTask: (item: TaskItem) => void;
  onMutateTask: (item: TaskItem, action: 'COMPLETE' | 'CANCEL') => void;
  busyId: string | null;
}) {
  const isFollowUp = item.kind === 'FOLLOW_UP';
  const busy = busyId === item.id;
  return <article className={`grid min-w-0 gap-1.5 rounded-control border p-2 ${isFollowUp ? 'border-info/30 bg-info/10' : item.kind === 'MEETING' ? 'border-warning/30 bg-warning/10' : 'border-brand-ink/20 bg-brand-soft'}`}>
    <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-2 gap-y-1 text-caption">
      <time className="whitespace-nowrap font-semibold tabular-nums text-ink-2" dateTime={new Date(item.dueDate).toISOString()}>{timeLabel(item.dueDate)}</time>
      <span className={`min-w-0 max-w-full break-words rounded-full px-1.5 py-0.5 text-right text-caption leading-tight font-medium ${isFollowUp ? 'bg-info/10 text-info' : item.kind === 'MEETING' ? 'bg-warning/10 text-warning' : 'bg-brand-soft text-brand-ink'}`}>{kindLabel(item)}</span>
    </div>
    <Link href={`/crm?lead=${encodeURIComponent(item.leadId)}`} onClick={onOpenLead ? (event) => { event.preventDefault(); onOpenLead(item.leadId); } : undefined} className="group flex min-h-tap min-w-0 items-center gap-1 text-caption desk:min-h-9 font-semibold leading-snug text-ink-2 hover:text-brand-ink focus-visible:outline-2 focus-visible:outline-brand-ink">
      <span className="min-w-0 flex-1 break-words">{item.leadName}</span><ArrowRightIcon className="shrink-0 text-ink-4 transition-colors group-hover:text-ink" size={13} aria-hidden="true" />
    </Link>
    <p className={`break-words text-caption leading-snug text-ink-3`} title={item.title}>{item.title}</p>
    <span className="break-words text-caption text-ink-3" title={`Responsável: ${item.assigneeName}`}>{item.assigneeName}</span>
    {item.kind === 'TASK' ? <div className="flex min-w-0 flex-wrap items-center justify-end gap-1 border-t border-line pt-1">
      <button type="button" disabled={busy} onClick={() => onEditTask(item)} aria-label={`Editar ação: ${item.title}`} title="Editar ação" className="grid size-tap desk:size-9 place-items-center rounded-control text-ink-3 hover:bg-surface-3 hover:text-ink disabled:opacity-40"><PencilSimpleIcon size={14} aria-hidden="true" /></button>
      <button type="button" disabled={busy} onClick={() => onMutateTask(item, 'COMPLETE')} aria-label={`Concluir ação: ${item.title}`} title={busy ? 'Salvando…' : 'Concluir ação'} className="grid size-tap desk:size-9 place-items-center rounded-control text-brand-ink hover:bg-brand-soft hover:text-brand-ink disabled:opacity-40"><CheckCircleIcon size={15} aria-hidden="true" /></button>
      <button type="button" disabled={busy} onClick={() => onMutateTask(item, 'CANCEL')} aria-label={`Cancelar ação: ${item.title}`} title="Cancelar ação" className="grid size-tap desk:size-9 place-items-center rounded-control text-ink-4 hover:bg-danger/10 hover:text-danger disabled:opacity-40"><XCircleIcon size={15} aria-hidden="true" /></button>
    </div> : null}
  </article>;
}

export function CrmActionQueue({ leads, members: initialMembers = [], currentMemberId, initialItems, onOpenLead, revision }: {
  leads: CrmTaskFormLead[];
  members?: CrmTaskFormMember[];
  currentMemberId?: string | null;
  initialItems?: QueueItem[];
  onOpenLead?: (leadId: string) => void;
  /** Changes whenever a company or its next action does: the list is read again. */
  revision?: string;
}) {
  const [items, setItems] = useState<QueueItem[]>(initialItems ?? []);
  const [members, setMembers] = useState<CrmTaskFormMember[]>(initialMembers);
  const [assignment, setAssignment] = useState<AssignmentFilter>('ALL');
  const [period, setPeriod] = useState<CrmQueuePeriod>('ALL');
  const [view, setView] = useState<'LIST' | 'CALENDAR'>('LIST');
  const [selectedDayKey, setSelectedDayKey] = useState<CrmCalendarDayKey | null>(() => getCrmCalendarDayKey(new Date()));
  const [creating, setCreating] = useState(false);
  const [initialDueDate, setInitialDueDate] = useState<string | undefined>();
  const [editingTask, setEditingTask] = useState<CrmTaskFormItem | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [selectedTaskVersions, setSelectedTaskVersions] = useState<SelectedTaskVersion[]>([]);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkAssigneeId, setBulkAssigneeId] = useState('');
  const [confirmBulkCancel, setConfirmBulkCancel] = useState(false);
  const [bulkError, setBulkError] = useState<string | null>(null);
  const [bulkNotice, setBulkNotice] = useState<string | null>(null);
  const [loading, setLoading] = useState(initialItems === undefined);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [actionError, setActionError] = useState<string | null>(null);

  const refresh = useCallback(async (quiet = false) => {
    try {
      const response = await fetch('/api/crm/tasks', { cache: 'no-store' });
      const payload = await response.json() as { error?: string; items?: QueueItem[]; members?: CrmTaskFormMember[] };
      if (!response.ok) throw new Error(payload.error ?? 'Não foi possível carregar as ações.');
      setItems(Array.isArray(payload.items) ? payload.items : []);
      if (Array.isArray(payload.members)) setMembers(payload.members);
      setLoadError(null);
    } catch (requestError) {
      if (!quiet) setLoadError(requestError instanceof Error ? requestError.message : 'Não foi possível carregar as ações.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const reload = () => void refresh(true);
    window.addEventListener(contactSavedEvent, reload);
    return () => window.removeEventListener(contactSavedEvent, reload);
  }, [refresh]);

  useEffect(() => {
    let active = true;
    const poll = () => { if (active && document.visibilityState === 'visible') void refresh(true); };
    void refresh();
    const intervalId = window.setInterval(poll, 12_000);
    document.addEventListener('visibilitychange', poll);
    return () => {
      active = false;
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', poll);
    };
  }, [refresh]);

  const seenRevision = useRef(revision);
  useEffect(() => {
    if (seenRevision.current === revision) return;
    seenRevision.current = revision;
    void refresh(true);
  }, [revision, refresh]);

  const visibleItems = useMemo(() => filterAndSortCrmQueue(items, {
    assigneeId: assignment === 'MINE' ? currentMemberId : null,
    period
  }), [items, assignment, currentMemberId, period]);
  const visibleTaskIds = useMemo(() => visibleItems.flatMap((item) => item.kind === 'TASK' ? [item.id] : []), [visibleItems]);
  const visibleTaskIdsKey = visibleTaskIds.join('|');
  const selectableTasks = useMemo(() => visibleItems.flatMap((item) => item.kind === 'TASK' ? [item] : []).slice(0, maxBulkTasks), [visibleItems]);
  const selectableTaskIds = useMemo(() => selectableTasks.map(({ id }) => id), [selectableTasks]);
  const selectedTaskIds = useMemo(() => selectedTaskVersions.map(({ id }) => id), [selectedTaskVersions]);
  const selectedVersionById = useMemo(() => new Map(selectedTaskVersions.map(({ id, updatedAt }) => [id, updatedAt])), [selectedTaskVersions]);
  const selectedTasks = useMemo(() => visibleItems.filter((item): item is TaskItem => item.kind === 'TASK' && selectedVersionById.has(item.id)), [visibleItems, selectedVersionById]);
  const staleSelectedCount = selectedTasks.filter((item) => selectedVersionById.get(item.id) !== item.updatedAt).length;
  const allSelectableTasksSelected = selectableTaskIds.length > 0 && selectableTaskIds.every((id) => selectedVersionById.has(id));

  useEffect(() => {
    const visibleIds = new Set(visibleTaskIdsKey ? visibleTaskIdsKey.split('|') : []);
    setSelectedTaskVersions((previous) => {
      const next = previous.filter(({ id }) => visibleIds.has(id));
      return next.length === previous.length ? previous : next;
    });
    setConfirmBulkCancel(false);
  }, [visibleTaskIdsKey]);

  useEffect(() => {
    if (view !== 'LIST') {
      setSelectedTaskVersions([]);
      setConfirmBulkCancel(false);
    }
  }, [view]);

  const todayKey = getCrmCalendarDayKey(new Date());
  const activeDayKey = selectedDayKey ?? todayKey;
  const weekDays = useMemo(() => activeDayKey ? getCrmCalendarWeek(activeDayKey) : [], [activeDayKey]);
  const itemsByDay = useMemo(() => {
    const grouped = new Map<CrmCalendarDayKey, QueueItem[]>();
    visibleItems.forEach((item) => {
      const dayKey = getCrmCalendarDayKey(item.dueDate);
      if (!dayKey) return;
      const dayItems = grouped.get(dayKey) ?? [];
      dayItems.push(item);
      grouped.set(dayKey, dayItems);
    });
    return grouped;
  }, [visibleItems]);
  const selectedDayItems = activeDayKey ? itemsByDay.get(activeDayKey) ?? [] : [];

  async function mutateTask(item: TaskItem, action: 'COMPLETE' | 'CANCEL') {
    if (bulkBusy) return;
    setBusyId(item.id);
    setActionError(null);
    try {
      const response = await fetch(`/api/crm/tasks/${encodeURIComponent(item.id)}`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ action })
      });
      const payload = await response.json() as { error?: string };
      if (!response.ok) throw new Error(payload.error ?? 'Não foi possível atualizar a ação.');
      await refresh(true);
    } catch (requestError) {
      setActionError(requestError instanceof Error ? requestError.message : 'Não foi possível atualizar a ação.');
      await refresh(true);
    } finally {
      setBusyId(null);
    }
  }

  function toggleTaskSelection(id: string, updatedAt: string) {
    setBulkError(null);
    setBulkNotice(null);
    setConfirmBulkCancel(false);
    setSelectedTaskVersions((previous) => previous.some((task) => task.id === id)
      ? previous.filter((task) => task.id !== id)
      : previous.length >= maxBulkTasks ? previous : [...previous, { id, updatedAt }]);
  }

  function toggleAllVisibleTasks() {
    setBulkError(null);
    setBulkNotice(null);
    setConfirmBulkCancel(false);
    setSelectedTaskVersions(allSelectableTasksSelected
      ? []
      : selectableTasks.map(({ id, updatedAt }) => ({ id, updatedAt })));
  }

  async function performBulkAction(action: 'COMPLETE' | 'CANCEL' | 'REASSIGN') {
    if (!selectedTasks.length || bulkBusy || busyId) return;
    setBulkBusy(true);
    setBulkError(null);
    setBulkNotice(null);
    try {
      const response = await fetch('/api/crm/tasks/bulk', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          action,
          items: selectedTaskVersions.map(({ id, updatedAt }) => ({ id, updatedAt })),
          ...(action === 'REASSIGN' ? { assigneeId: bulkAssigneeId } : {})
        })
      });
      const payload = await response.json() as { error?: string; updatedCount?: number; skippedCount?: number; unchangedCount?: number };
      if (!response.ok || typeof payload.updatedCount !== 'number' || typeof payload.skippedCount !== 'number' || typeof payload.unchangedCount !== 'number') {
        throw new Error(payload.error ?? 'Não foi possível aplicar as alterações em lote.');
      }
      const labels = { COMPLETE: 'concluídas', CANCEL: 'canceladas', REASSIGN: 'reatribuídas' };
      const details = [`${payload.updatedCount} ${payload.updatedCount === 1 ? 'tarefa' : 'tarefas'} ${labels[action]}`];
      if (payload.skippedCount) details.push(`${payload.skippedCount} ignorada${payload.skippedCount === 1 ? '' : 's'} por ter mudado ou não estar mais pendente`);
      if (payload.unchangedCount) details.push(`${payload.unchangedCount} já estava${payload.unchangedCount === 1 ? '' : 'm'} com esse responsável`);
      setBulkNotice(`${details.join('; ')}.`);
      setSelectedTaskVersions([]);
      setBulkAssigneeId('');
      setConfirmBulkCancel(false);
      await refresh(true);
    } catch (requestError) {
      setBulkError(requestError instanceof Error ? requestError.message : 'Não foi possível aplicar as alterações em lote.');
      await refresh(true);
    } finally {
      setBulkBusy(false);
    }
  }

  const formSaved = () => {
    setCreating(false);
    setEditingTask(null);
    setInitialDueDate(undefined);
    void refresh(true);
  };

  const editTask = (item: TaskItem) => {
    setCreating(false);
    setInitialDueDate(undefined);
    setEditingTask({ id: item.id, leadId: item.leadId, title: item.title, taskType: item.taskType, priority: item.priority, dueDate: new Date(item.dueDate).toISOString(), assigneeId: item.assigneeId, updatedAt: item.updatedAt });
  };

  const openCreateForDay = (dayKey: CrmCalendarDayKey) => {
    setSelectedDayKey(dayKey);
    setEditingTask(null);
    setInitialDueDate(`${dayKey}T09:00`);
    setCreating(true);
  };

  const moveSelectedDay = (days: number) => {
    if (!activeDayKey) return;
    setSelectedDayKey(shiftCrmCalendarDayKey(activeDayKey, days));
  };

  return <section aria-label="Ações do funil" data-testid="crm-action-queue" className="grid min-w-0 gap-4">
    <header className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-4">
      <div className="min-w-0">
        <h2 className="text-headline font-semibold tracking-tight text-ink">Ações do funil</h2>
        <p className="mt-1 text-body text-ink-3">Tarefas da equipe e retornos em uma fila compartilhada.</p>
      </div>
      <button type="button" onClick={() => { if (creating) { setCreating(false); setInitialDueDate(undefined); } else { setCreating(true); setEditingTask(null); setInitialDueDate(undefined); } }} className="inline-flex min-h-tap desk:min-h-9 items-center justify-center gap-2 rounded-control bg-brand px-4 text-body font-semibold text-on-brand hover:brightness-105 active:scale-[0.98]">
        <PlusIcon size={16} aria-hidden="true" /> Nova ação
      </button>
    </header>

    {creating ? <CrmTaskForm key={initialDueDate ?? 'new-task'} leads={leads} members={members} currentMemberId={currentMemberId} initialDueDate={initialDueDate} onCancel={() => { setCreating(false); setInitialDueDate(undefined); }} onSaved={formSaved} /> : null}
    {editingTask ? <CrmTaskForm key={editingTask.id} leads={leads} members={members} currentMemberId={currentMemberId} initialTask={editingTask} onCancel={() => setEditingTask(null)} onSaved={formSaved} /> : null}

    <div className="grid gap-3 lg:grid-cols-[auto_minmax(0,1fr)] lg:items-center">
      <div role="group" aria-label="Responsável das ações" className="grid grid-cols-2 gap-2 rounded-control bg-surface-2 p-0.5">
        <button type="button" aria-pressed={assignment === 'ALL'} onClick={() => { setSelectedTaskVersions([]); setConfirmBulkCancel(false); setAssignment('ALL'); }} className={`min-h-tap desk:min-h-9 rounded-control px-3 text-caption font-semibold ${assignment === 'ALL' ? 'bg-surface-3 text-ink' : 'text-ink-3 hover:text-ink-2'}`}>Todas</button>
        <button type="button" aria-pressed={assignment === 'MINE'} onClick={() => { setSelectedTaskVersions([]); setConfirmBulkCancel(false); setAssignment('MINE'); }} disabled={!currentMemberId} className={`min-h-tap desk:min-h-9 rounded-control px-3 text-caption font-semibold disabled:cursor-not-allowed disabled:opacity-40 ${assignment === 'MINE' ? 'bg-surface-3 text-ink' : 'text-ink-3 hover:text-ink-2'}`}>Atribuídas a mim</button>
      </div>
      <div role="group" aria-label="Período das ações" className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {periodOptions.map((option) => <button key={option.value} type="button" aria-pressed={period === option.value} onClick={() => { setSelectedTaskVersions([]); setConfirmBulkCancel(false); setPeriod(option.value); }} className={`min-h-tap desk:min-h-9 rounded-control border px-3 text-caption font-semibold ${period === option.value ? 'border-brand-ink/45 bg-brand-soft text-brand-ink' : 'border-line text-ink-3 hover:border-line hover:text-ink-2'}`}>{option.label}</button>)}
      </div>
    </div>

    {loadError ? <div className="flex flex-wrap items-center justify-between gap-3 rounded-control border border-danger/40 bg-danger/10 p-3 text-body text-danger"><p role="alert">{loadError}</p><button type="button" onClick={() => void refresh()} className="min-h-tap desk:min-h-9 rounded-control border border-danger/40 px-3 text-caption font-semibold">Tentar novamente</button></div> : null}
    {actionError ? <p role="alert" className="rounded-control border border-warning/40 bg-warning/10 p-3 text-body text-warning">{actionError}</p> : null}

    <div role="group" aria-label="Visualização das ações" className="flex w-fit max-w-full gap-1 rounded-control bg-surface-2 p-0.5">
      <button type="button" aria-pressed={view === 'LIST'} onClick={() => setView('LIST')} className={`inline-flex min-h-tap desk:min-h-9 items-center gap-2 rounded-control px-3 text-caption font-semibold ${view === 'LIST' ? 'bg-surface-3 text-ink' : 'text-ink-3 hover:text-ink-2'}`}><ListBulletsIcon size={15} aria-hidden="true" />Lista</button>
      <button type="button" aria-pressed={view === 'CALENDAR'} onClick={() => { setView('CALENDAR'); setSelectedTaskVersions([]); setConfirmBulkCancel(false); }} className={`inline-flex min-h-tap desk:min-h-9 items-center gap-2 rounded-control px-3 text-caption font-semibold ${view === 'CALENDAR' ? 'bg-surface-3 text-ink' : 'text-ink-3 hover:text-ink-2'}`}><CalendarBlankIcon size={15} aria-hidden="true" />Calendário</button>
    </div>
    <CrmSavedViewManager scope="ACTIONS" enabled={Boolean(currentMemberId)} currentFilters={{ assignment, period, view }} presets={[
      { id: 'my-actions', name: 'Minhas ações', disabled: !currentMemberId, filters: { assignment: 'MINE', period: 'ALL', view: 'LIST' } },
      { id: 'overdue-actions', name: 'Atrasadas', filters: { assignment: 'ALL', period: 'OVERDUE', view: 'LIST' } }
    ]} onApply={(filters) => {
      if (!('assignment' in filters)) return;
      setSelectedTaskVersions([]);
      setConfirmBulkCancel(false);
      setAssignment(filters.assignment);
      setPeriod(filters.period);
      setView(filters.view);
      if (filters.view === 'CALENDAR') setSelectedDayKey(getCrmCalendarDayKey(new Date()));
    }} />

    {view === 'LIST' && (visibleTaskIds.length > 0 || bulkNotice || bulkError) ? <section aria-label="Ações em lote" className="grid min-w-0 gap-3 rounded-card bg-surface-1 p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label className="flex min-h-tap desk:min-h-9 cursor-pointer items-center gap-2 text-caption font-semibold text-ink-2">
          <input type="checkbox" checked={allSelectableTasksSelected} onChange={toggleAllVisibleTasks} disabled={bulkBusy || busyId !== null || selectableTaskIds.length === 0} aria-label="Selecionar até 100 tarefas visíveis" className="size-4 accent-brand disabled:cursor-not-allowed disabled:opacity-40" />
          {visibleTaskIds.length > maxBulkTasks ? `Selecionar ${maxBulkTasks} primeiras tarefas` : `Selecionar tarefas visíveis (${visibleTaskIds.length})`}
        </label>
        <span className="text-caption text-ink-4">{selectedTasks.length} selecionada{selectedTasks.length === 1 ? '' : 's'} · máximo {maxBulkTasks} por operação</span>
      </div>
      <p className="text-caption text-ink-4">Somente tarefas manuais entram em lote. Retornos automáticos continuam individuais.</p>
      {selectedTasks.length ? <div className="flex flex-wrap items-center gap-2 border-t border-line pt-3">
        <button type="button" disabled={bulkBusy || busyId !== null || staleSelectedCount > 0} onClick={() => void performBulkAction('COMPLETE')} className="min-h-tap desk:min-h-9 rounded-control bg-brand px-3 text-caption font-semibold text-on-brand hover:brightness-105 disabled:cursor-not-allowed disabled:opacity-45">{bulkBusy ? 'Aplicando…' : 'Concluir selecionadas'}</button>
        <button type="button" disabled={bulkBusy || busyId !== null || staleSelectedCount > 0} onClick={() => { setConfirmBulkCancel(true); setBulkError(null); setBulkNotice(null); }} className="min-h-tap desk:min-h-9 rounded-control border border-danger/40 px-3 text-caption font-semibold text-danger hover:bg-danger/10 disabled:cursor-not-allowed disabled:opacity-45">Cancelar selecionadas</button>
        <label className="grid min-w-48 flex-1 gap-1 text-caption font-medium text-ink-3 sm:flex-none">
          Novo responsável
          <select aria-label="Novo responsável das tarefas selecionadas" value={bulkAssigneeId} onChange={(event) => setBulkAssigneeId(event.target.value)} disabled={bulkBusy} className="min-h-tap desk:min-h-9 w-full rounded-control border border-line bg-surface-2 px-3 text-caption text-ink outline-none focus:border-brand-ink/60 disabled:opacity-45 sm:min-w-52">
            <option value="">Selecionar membro</option>
            {members.map((member) => <option key={member.id} value={member.id}>{member.name}</option>)}
          </select>
        </label>
        <button type="button" disabled={bulkBusy || busyId !== null || staleSelectedCount > 0 || !bulkAssigneeId} onClick={() => void performBulkAction('REASSIGN')} className="min-h-tap desk:min-h-9 rounded-control border border-line px-3 text-caption font-semibold text-ink-2 hover:bg-surface-3 disabled:cursor-not-allowed disabled:opacity-40">Reatribuir</button>
      </div> : null}
      {confirmBulkCancel && selectedTasks.length ? <div className="flex flex-wrap items-center justify-between gap-2 rounded-control border border-danger/40 bg-danger/10 p-3">
        <p className="text-caption text-danger">Cancelar {selectedTasks.length} {selectedTasks.length === 1 ? 'tarefa selecionada' : 'tarefas selecionadas'}? Essa operação não apaga o histórico.</p>
        <div className="flex items-center gap-2">
          <button type="button" disabled={bulkBusy || busyId !== null || staleSelectedCount > 0} onClick={() => void performBulkAction('CANCEL')} className="min-h-tap desk:min-h-9 rounded-control bg-danger px-3 text-caption font-semibold text-on-danger disabled:opacity-45">Confirmar cancelamento</button>
          <button type="button" onClick={() => setConfirmBulkCancel(false)} className="min-h-tap desk:min-h-9 rounded-control px-3 text-caption font-semibold text-ink-3 hover:bg-surface-3">Voltar</button>
        </div>
      </div> : null}
      {bulkError ? <p role="alert" className="text-caption text-danger">{bulkError}</p> : null}
      {bulkNotice ? <p role="status" className="text-caption text-ink-2">{bulkNotice}</p> : null}
      {staleSelectedCount ? <p role="status" className="text-caption text-warning">{staleSelectedCount} tarefa{staleSelectedCount === 1 ? ' selecionada mudou' : 's selecionadas mudaram'} desde a seleção. Desmarque e selecione novamente para aplicar a versão atual.</p> : null}
    </section> : null}

    {view === 'CALENDAR' ? <section aria-label="Calendário das ações" className="grid min-w-0 gap-3">
      <header className="flex min-w-0 flex-wrap items-center justify-between gap-3 rounded-card bg-surface-1 p-3 sm:p-4">
        <div className="min-w-0">
          <h3 className="text-body font-semibold text-ink">Calendário</h3>
          <p className="mt-1 text-caption text-ink-3">
            <span className="xl:hidden">{activeDayKey ? formatCrmCalendarDayKey(activeDayKey, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }) : 'Escolha uma data'}</span>
            <span className="hidden xl:inline">{weekDays.length ? `${formatCrmCalendarDayKey(weekDays[0], { day: 'numeric', month: 'short', year: 'numeric' })} – ${formatCrmCalendarDayKey(weekDays[6], { day: 'numeric', month: 'short', year: 'numeric' })}` : 'Escolha uma semana'}</span>
            <span className="ml-2 text-ink-4">Fuso de São Paulo</span>
          </p>
        </div>
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1 xl:hidden" role="group" aria-label="Navegar pelos dias">
            <button type="button" onClick={() => moveSelectedDay(-1)} aria-label="Dia anterior" className="grid size-tap desk:size-9 place-items-center rounded-control border border-line text-ink-3 hover:bg-surface-3 hover:text-ink"><CaretLeftIcon size={18} aria-hidden="true" /></button>
            <button type="button" onClick={() => { if (todayKey) setSelectedDayKey(todayKey); }} className="min-h-tap desk:min-h-9 rounded-control border border-line px-3 text-caption font-semibold text-ink-3 hover:bg-surface-3 hover:text-ink">Hoje</button>
            <button type="button" onClick={() => moveSelectedDay(1)} aria-label="Próximo dia" className="grid size-tap desk:size-9 place-items-center rounded-control border border-line text-ink-3 hover:bg-surface-3 hover:text-ink"><CaretRightIcon size={18} aria-hidden="true" /></button>
          </div>
          <div className="hidden items-center gap-1 xl:flex" role="group" aria-label="Navegar pelas semanas">
            <button type="button" onClick={() => moveSelectedDay(-7)} aria-label="Semana anterior" className="grid size-tap desk:size-9 place-items-center rounded-control border border-line text-ink-3 hover:bg-surface-3 hover:text-ink"><CaretLeftIcon size={18} aria-hidden="true" /></button>
            <button type="button" onClick={() => { if (todayKey) setSelectedDayKey(todayKey); }} className="min-h-tap desk:min-h-9 rounded-control border border-line px-3 text-caption font-semibold text-ink-3 hover:bg-surface-3 hover:text-ink">Hoje</button>
            <button type="button" onClick={() => moveSelectedDay(7)} aria-label="Próxima semana" className="grid size-tap desk:size-9 place-items-center rounded-control border border-line text-ink-3 hover:bg-surface-3 hover:text-ink"><CaretRightIcon size={18} aria-hidden="true" /></button>
          </div>
        </div>
      </header>

      {loading ? <p className="rounded-card border border-dashed border-line px-4 py-10 text-center text-body text-ink-3">Carregando ações da equipe…</p> : <>
        <div className="hidden min-w-0 gap-2 xl:grid xl:grid-cols-7">
          {weekDays.map((dayKey) => {
            const dayItems = itemsByDay.get(dayKey) ?? [];
            const isToday = dayKey === todayKey;
            const isSelected = dayKey === activeDayKey;
            return <section key={dayKey} aria-label={`Ações para ${formatCrmCalendarDayKey(dayKey, { weekday: 'long', day: 'numeric', month: 'long' })}`} className={`grid min-h-64 min-w-0 content-start gap-2 rounded-card border p-2 ${isSelected ? 'border-brand-ink/45 bg-brand-soft' : 'border-transparent bg-surface-1'}`}>
              <div className="flex min-w-0 items-start justify-between gap-1 border-b border-line pb-2">
                <button type="button" aria-pressed={isSelected} onClick={() => setSelectedDayKey(dayKey)} className="min-w-0 text-left">
                  <span className={`block text-caption font-semibold ${isToday ? 'text-brand-ink' : 'text-ink-3'}`}>{formatCrmCalendarDayKey(dayKey, { weekday: 'short' })}{isToday ? ' · Hoje' : ''}</span>
                  <span className="text-body font-semibold tabular-nums text-ink-2">{formatCrmCalendarDayKey(dayKey, { day: 'numeric', month: 'short' })}</span>
                </button>
                <button type="button" onClick={() => openCreateForDay(dayKey)} aria-label={`Criar ação para ${formatCrmCalendarDayKey(dayKey, { day: 'numeric', month: 'long' })}`} title="Nova ação neste dia" className="grid size-tap desk:size-9 shrink-0 place-items-center rounded-control text-ink-3 hover:bg-brand-soft hover:text-brand-ink"><PlusIcon size={15} aria-hidden="true" /></button>
              </div>
              <div className="grid max-h-[min(58vh,36rem)] min-w-0 content-start gap-1.5 overflow-y-auto overscroll-contain pr-0.5">
                {dayItems.length ? dayItems.map((item) => <CalendarEvent key={`${item.kind}:${item.id}`} item={item} compact onOpenLead={onOpenLead} onEditTask={editTask} onMutateTask={(task, action) => void mutateTask(task, action)} busyId={busyId} />) : <p className="py-5 text-center text-caption text-ink-4">Sem ações</p>}
              </div>
            </section>;
          })}
        </div>
        <div className="grid min-w-0 gap-3 xl:hidden">
          <div className="flex items-center justify-between gap-3 rounded-card bg-surface-1 px-4 py-3">
            <div className="min-w-0">
              <p className="break-words text-body font-semibold text-ink">{activeDayKey ? formatCrmCalendarDayKey(activeDayKey, { weekday: 'long', day: 'numeric', month: 'long' }) : 'Data inválida'}</p>
              <p className="mt-0.5 text-caption text-ink-3">{plural(selectedDayItems.length, 'ação', 'ações')}</p>
            </div>
            {activeDayKey ? <button type="button" onClick={() => openCreateForDay(activeDayKey)} className="inline-flex min-h-tap desk:min-h-9 shrink-0 items-center gap-1.5 rounded-control border border-brand-ink/35 px-3 text-caption font-semibold text-brand-ink hover:bg-brand-soft"><PlusIcon size={14} aria-hidden="true" />Nova ação</button> : null}
          </div>
          {selectedDayItems.length ? <ul className="grid min-w-0 gap-2">{selectedDayItems.map((item) => <li key={`${item.kind}:${item.id}`}><CalendarEvent item={item} onOpenLead={onOpenLead} onEditTask={editTask} onMutateTask={(task, action) => void mutateTask(task, action)} busyId={busyId} /></li>)}</ul> : <p className="rounded-card border border-dashed border-line px-4 py-10 text-center text-body text-ink-3">Nenhuma ação para este dia.</p>}
        </div>
      </>}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-caption text-ink-3"><span className="inline-flex items-center gap-1.5"><span className="size-2 rounded-full bg-brand" />Tarefas</span><span className="inline-flex items-center gap-1.5"><span className="size-2 rounded-full bg-info" />Retornos</span><span className="inline-flex items-center gap-1.5"><span className="size-2 rounded-full bg-warning" />Reuniões</span></div>
    </section> : <div aria-live="polite" className="grid min-w-0 gap-2">
      {loading ? <p className="rounded-card border border-dashed border-line px-4 py-10 text-center text-body text-ink-3">Carregando ações da equipe…</p> : visibleItems.length ? <ul className="grid gap-2">
        {visibleItems.map((item) => <li key={`${item.kind}:${item.id}`} className="grid min-w-0 gap-3 rounded-card bg-surface-1 p-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-center sm:p-4">
          <div className="flex min-w-0 items-start gap-3">
            {item.kind === 'TASK' ? <label className="mt-2 grid size-tap shrink-0 cursor-pointer place-items-center rounded-control desk:size-9 focus-within:outline-2 focus-within:outline-brand-ink">
              <input type="checkbox" checked={selectedTaskIds.includes(item.id)} onChange={() => toggleTaskSelection(item.id, item.updatedAt)} disabled={bulkBusy || busyId !== null || (!selectedTaskIds.includes(item.id) && selectedTaskIds.length >= maxBulkTasks)} aria-label={`Selecionar tarefa: ${item.title}`} className="size-4 accent-brand disabled:cursor-not-allowed disabled:opacity-40" />
            </label> : null}
            <span className={`mt-0.5 grid size-9 shrink-0 place-items-center rounded-control ${item.kind === 'FOLLOW_UP' ? 'bg-info/10 text-info' : item.kind === 'MEETING' ? 'bg-warning/10 text-warning' : 'bg-brand-soft text-brand-ink'}`} aria-hidden="true">
              {item.kind === 'FOLLOW_UP' ? <ClockIcon size={18} /> : item.kind === 'MEETING' ? <CalendarBlankIcon size={18} /> : <CheckCircleIcon size={18} />}
            </span>
            <div className="min-w-0 flex-1">
              <Link href={`/crm?lead=${encodeURIComponent(item.leadId)}`} onClick={onOpenLead ? (event) => { event.preventDefault(); onOpenLead(item.leadId); } : undefined} className="group inline-flex min-h-tap desk:min-h-9 max-w-full items-center gap-1.5 text-body font-semibold text-ink-2 hover:text-brand-ink focus-visible:outline-2 focus-visible:outline-brand-ink">
                <span className="min-w-0 break-words text-left">{item.leadName}</span><ArrowRightIcon className="shrink-0 text-ink-4 transition-colors group-hover:text-ink" size={15} aria-hidden="true" />
              </Link>
              <p className="break-words text-body text-ink-2">{item.title}</p>
              <div className="mt-1 flex flex-wrap items-center gap-x-3 gap-y-1 text-caption text-ink-3">
                <span>{kindLabel(item)}</span>
                <span>Responsável: {item.assigneeName}</span>
                <time dateTime={new Date(item.dueDate).toISOString()}>{dateLabel(item.dueDate)}</time>
                {item.kind === 'TASK' ? <span>Prioridade {priorityLabels[item.priority]}</span> : null}
              </div>
            </div>
          </div>
          {item.kind === 'TASK' ? <div className="grid grid-cols-3 gap-2 sm:flex sm:justify-end">
            <button type="button" disabled={busyId === item.id || bulkBusy} onClick={() => editTask(item)} className="min-h-tap desk:min-h-9 rounded-control border border-line px-2.5 text-caption font-semibold text-ink-2 hover:bg-surface-3 disabled:opacity-50"><PencilSimpleIcon size={15} className="mr-1 inline" aria-hidden="true" />Editar</button>
            <button type="button" disabled={busyId === item.id || bulkBusy} onClick={() => void mutateTask(item, 'COMPLETE')} className="min-h-tap desk:min-h-9 rounded-control border border-brand-ink/40 px-2.5 text-caption font-semibold text-brand-ink hover:bg-brand-soft disabled:opacity-50">{busyId === item.id || bulkBusy ? 'Salvando…' : 'Concluir'}</button>
            <button type="button" disabled={busyId === item.id || bulkBusy} onClick={() => void mutateTask(item, 'CANCEL')} aria-label={`Cancelar ação: ${item.title}`} className="min-h-tap desk:min-h-9 rounded-control border border-line px-2.5 text-caption font-semibold text-ink-3 hover:border-danger/40 hover:text-danger disabled:opacity-50"><XCircleIcon size={15} className="mr-1 inline" aria-hidden="true" />Cancelar</button>
          </div> : <Link href={`/crm?lead=${encodeURIComponent(item.leadId)}`} onClick={onOpenLead ? (event) => { event.preventDefault(); onOpenLead(item.leadId); } : undefined} className="inline-flex min-h-tap desk:min-h-9 items-center justify-center gap-2 rounded-control border border-line px-3 text-caption font-semibold text-ink-3 hover:border-line hover:text-ink">Abrir empresa <ArrowRightIcon size={14} aria-hidden="true" /></Link>}
        </li>)}
      </ul> : <p className="rounded-card border border-dashed border-line px-4 py-10 text-center text-body text-ink-3">Nenhuma ação neste filtro.</p>}
    </div>}
    <p className="text-caption text-ink-4">Alterações são compartilhadas com a equipe e atualizadas automaticamente.</p>
  </section>;
}
