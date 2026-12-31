'use client';

import { useActionState, useEffect, useRef, useState, type ReactNode } from 'react';
import { useRouter } from 'next/navigation';
import { PlusIcon, TrashIcon, XIcon } from '@phosphor-icons/react';

import { isMoneyEntry, parseMoney } from '@/lib/company-fields';
import { applyGoalSuggestions, createGoalSaveFormData, removeCustomGoalsByGroup, removePdfImportedCustomGoals, removeRedundantCustomGoals } from '@/lib/goal-import-state';
import { customGoalGroupKeys, customGoalGroups, getCustomGoalGroup, groupCustomGoals, inferCustomGoalGroup, updateCustomGoalDraft, type CustomGoalGroup, type CustomGoalMetric } from '@/lib/custom-goals';
import type { GoalMetricActuals } from '@/lib/metrics';
import { getGoalPeriodWindow, type GoalPeriodWindow } from '@/lib/goal-periods';
import { closeGoalCycle, removeImportedPdfGoals, removeRedundantGoalsFromCycle, saveCustomGoalsForCycle, saveMonthlyGoal, saveWeeklyGoal } from './actions';
import { initialGoalActionState, type GoalActionState } from './goal-form-state';
import { CustomGoalMetricRow } from './custom-goal-metrics';
import { GoalImporter } from './goal-importer';
import { Button, Card, fieldClass } from '@/components/ui';
import { Menu, type MenuItem } from '@/components/ui/menu';
import { Sheet } from '@/components/ui/sheet';
import { formatGoalValue, formatMoney } from '@/lib/goal-format';

type GoalRecord = {
  approachesTarget: number | null;
  interestsTarget: number | null;
  meetingsTarget: number | null;
  proposalsSentTarget: number | null;
  salesTarget: number | null;
  revenueTarget: number | null;
  mrrTarget: number | null;
  followUpsCompletedTarget: number | null;
  conversionRateTarget: number | null;
  customGoals: CustomGoalMetric[];
} | null;

const metricGroups = [
  {
    key: 'prospecting',
    title: 'Prospecção',
    description: 'Novas conversas e oportunidades para o time.',
    fields: [
      { key: 'approaches', goalKey: 'approachesTarget', label: 'Abordagens', min: '1', step: '1' },
      { key: 'interests', goalKey: 'interestsTarget', label: 'Interesses', min: '1', step: '1' }
    ]
  },
  {
    key: 'progress',
    title: 'Avanço',
    description: 'Relacionamentos que seguem pelo funil.',
    fields: [
      { key: 'meetings', goalKey: 'meetingsTarget', label: 'Reuniões', min: '1', step: '1' },
      { key: 'proposalsSent', goalKey: 'proposalsSentTarget', label: 'Propostas enviadas', min: '1', step: '1' },
      { key: 'followUpsCompleted', goalKey: 'followUpsCompletedTarget', label: 'Retornos concluídos', min: '1', step: '1' },
      { key: 'sales', goalKey: 'salesTarget', label: 'Vendas fechadas', min: '1', step: '1' }
    ]
  },
  {
    key: 'revenue',
    title: 'Receita',
    description: 'Resultados que se transformam em crescimento.',
    fields: [
      { key: 'revenue', goalKey: 'revenueTarget', label: 'Receita de vendas', min: '0.01', step: '0.01' },
      { key: 'mrr', goalKey: 'mrrTarget', label: 'Mensalidade (MRR)', min: '0.01', step: '0.01' },
      { key: 'conversionRate', goalKey: 'conversionRateTarget', label: 'Taxa de conversão', min: '1', max: '100', step: '0.1' }
    ]
  }
] as const;

const primaryGroupKeys = new Set<CustomGoalGroup>(['prospecting', 'progress', 'revenue']);

type GoalTargetField = typeof metricGroups[number]['fields'][number]['key'];
type GoalTargetDraft = Record<GoalTargetField, string>;

function goalDraftFromRecord(goal: GoalRecord): GoalTargetDraft {
  return Object.fromEntries(metricGroups.flatMap((group) => group.fields.map((field) => [field.key, goal?.[field.goalKey]?.toString() ?? '']))) as GoalTargetDraft;
}

const dateFormatter = new Intl.DateTimeFormat('pt-BR', {
  timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit', year: 'numeric'
});
function inclusiveEnd(period: GoalPeriodWindow) {
  return new Date(period.end.getTime() - 1);
}

function cycleProgress(period: GoalPeriodWindow, now: Date) {
  const duration = period.end.getTime() - period.start.getTime();
  const elapsed = now.getTime() - period.start.getTime();
  const ratio = Math.max(0, Math.min(1, elapsed / duration));
  return { ratio, percent: Math.round(ratio * 100), daysLeft: Math.max(0, Math.ceil((period.end.getTime() - now.getTime()) / 86_400_000)) };
}

export function GoalForm({
  kind,
  period,
  goal,
  actuals,
  customActuals,
  monthlyStartDay,
  now,
  summary,
  canEdit = true
}: {
  kind: 'WEEKLY' | 'MONTHLY';
  period: GoalPeriodWindow;
  goal: GoalRecord;
  actuals: GoalMetricActuals;
  customActuals: Record<string, number>;
  monthlyStartDay: number;
  now: Date;
  summary?: ReactNode;
  canEdit?: boolean;
}) {
  const router = useRouter();
  const action = kind === 'WEEKLY' ? saveWeeklyGoal : saveMonthlyGoal;
  const [state, formAction, pending] = useActionState<GoalActionState, FormData>(action, initialGoalActionState);
  const [draft, setDraft] = useState(() => goalDraftFromRecord(goal));
  const [customGoals, setCustomGoals] = useState(() => removeRedundantCustomGoals(goal?.customGoals ?? []));
  const [editingCustomGoalId, setEditingCustomGoalId] = useState<string | null>(null);
  const [importPending, setImportPending] = useState(false);
  const [customGoalSavePending, setCustomGoalSavePending] = useState(false);
  const [cycleClosePending, setCycleClosePending] = useState(false);
  const [cycleConfirmationOpen, setCycleConfirmationOpen] = useState(false);
  const [importerOpen, setImporterOpen] = useState(false);
  const [cycleCloseError, setCycleCloseError] = useState<string | null>(null);
  // A number field with text the browser cannot read arrives empty, which would erase the goal.
  const [unreadable, setUnreadable] = useState<string[]>([]);
  const [customGoalsDirty, setCustomGoalsDirty] = useState(false);
  const [importerBusy, setImporterBusy] = useState(false);
  const [importerRevision, setImporterRevision] = useState(0);
  const [goalNotice, setGoalNotice] = useState<GoalActionState | null>(null);
  // The answer to "Salvar metas" replaces whatever an indicator said on the way.
  useEffect(() => { if (state.status !== 'idle') setGoalNotice(null); }, [state]);
  const [monthlyStartDayDraft, setMonthlyStartDayDraft] = useState(String(monthlyStartDay));
  const legacyRedundantGoals = Boolean(goal && removeRedundantCustomGoals(goal.customGoals).length < goal.customGoals.length);
  const cleanupStarted = useRef(false);
  const numericStartDay = Number(monthlyStartDayDraft);
  const displayedPeriod = kind === 'MONTHLY' && Number.isInteger(numericStartDay) && numericStartDay >= 1 && numericStartDay <= 31
    ? getGoalPeriodWindow('MONTHLY', now, numericStartDay, period.start)
    : period;
  const progress = cycleProgress(displayedPeriod, now);
  const endLabel = inclusiveEnd(displayedPeriod);
  const daysLabel = progress.daysLeft === 1 ? '1 dia restante' : `${progress.daysLeft} dias restantes`;
  const panelTitle = kind === 'WEEKLY' ? 'Metas semanais da equipe' : 'Metas mensais da equipe';

  function closeCycle() {
    if (pending || importPending || importerBusy || customGoalSavePending || customGoalsDirty || cycleClosePending) {
      setGoalNotice({ status: 'idle', message: 'Aguarde o salvamento terminar para encerrar o ciclo.' });
      return;
    }
    setCycleCloseError(null);
    setCycleConfirmationOpen(true);
  }

  async function confirmCycleClose() {
    if (cycleClosePending) return;
    setCycleClosePending(true);
    try {
      const result = await closeGoalCycle(kind);
      setGoalNotice(result);
      if (result.status === 'saved') {
        setCycleConfirmationOpen(false);
        router.refresh();
      } else {
        setCycleCloseError(result.message);
      }
    } catch {
      const message = 'Não foi possível encerrar o ciclo agora. Tente novamente.';
      setCycleCloseError(message);
      setGoalNotice({ status: 'error', message });
    } finally {
      setCycleClosePending(false);
    }
  }

  useEffect(() => {
    if (!canEdit || !legacyRedundantGoals || cleanupStarted.current) return;
    cleanupStarted.current = true;
    void removeRedundantGoalsFromCycle(kind).then(setGoalNotice);
  }, [canEdit, kind, legacyRedundantGoals]);

  async function persistCustomGoalList(nextCustomGoals: CustomGoalMetric[]): Promise<GoalActionState> {
    setCustomGoalSavePending(true);
    setGoalNotice({ status: 'idle', message: 'Salvando indicador…' });
    try {
      const result = await saveCustomGoalsForCycle(kind, JSON.stringify(nextCustomGoals));
      setGoalNotice(result);
      if (result.status === 'saved') setCustomGoalsDirty(false);
      return result;
    } catch {
      const result: GoalActionState = { status: 'error', message: 'Não foi possível salvar o indicador agora. Ele continua no formulário; tente novamente.' };
      setGoalNotice(result);
      return result;
    } finally {
      setCustomGoalSavePending(false);
    }
  }

  function commitCustomGoal(id: string, inferredGroup?: CustomGoalGroup) {
    if (!customGoalsDirty || pending || importPending || importerBusy || customGoalSavePending) return;
    const nextCustomGoals = inferredGroup
      ? customGoals.map((item) => item.id === id ? { ...item, group: inferredGroup } : item)
      : customGoals;
    const previousGoal = customGoals.find((item) => item.id === id);
    const updatedGoal = nextCustomGoals.find((item) => item.id === id);
    if (previousGoal && updatedGoal && getCustomGoalGroup(previousGoal) !== getCustomGoalGroup(updatedGoal)) {
      setCustomGoals(nextCustomGoals);
    }
    void persistCustomGoalList(nextCustomGoals);
  }

  async function applyImportedSuggestions(suggestions: Parameters<typeof applyGoalSuggestions>[2]): Promise<GoalActionState> {
    setGoalNotice(null);
    const merged = applyGoalSuggestions(draft, customGoals, suggestions);
    const nextDraft = { ...draft, ...merged.targets };
    setDraft(nextDraft);
    setCustomGoals(merged.customGoals);

    setImportPending(true);
    try {
      const result = await action(initialGoalActionState, createGoalSaveFormData(
        nextDraft,
        merged.customGoals,
        kind === 'MONTHLY' ? monthlyStartDayDraft : undefined
      ));
      if (result.status === 'saved') setCustomGoalsDirty(false);
      return result;
    } catch {
      return { status: 'error', message: 'Não foi possível salvar as metas importadas. Elas continuam no formulário; tente salvar novamente.' };
    } finally {
      setImportPending(false);
    }
  }

  async function restoreDefaultGoals() {
    const nextCustomGoals = removePdfImportedCustomGoals(customGoals);
    if (nextCustomGoals.length === customGoals.length || pending || importPending || importerBusy || customGoalSavePending) return;

    setImportPending(true);
    setGoalNotice({ status: 'idle', message: 'Removendo metas importadas…' });
    try {
      const result = await removeImportedPdfGoals(kind);
      setGoalNotice(result);
      if (result.status === 'saved') {
        setCustomGoals(nextCustomGoals);
        setEditingCustomGoalId((current) => nextCustomGoals.some((goal) => goal.id === current) ? current : null);
        setImporterRevision((current) => current + 1);
      }
    } catch {
      setGoalNotice({ status: 'error', message: 'Não foi possível remover as metas importadas agora. Tente novamente.' });
    } finally {
      setImportPending(false);
    }
  }

  function updateCustomGoal(id: string, changes: Partial<CustomGoalMetric>) {
    setGoalNotice(null);
    setCustomGoalsDirty(true);
    const nextCustomGoals = customGoals.map((item) => item.id === id ? updateCustomGoalDraft(item, changes) : item);
    const previousGoal = customGoals.find((item) => item.id === id);
    const updatedGoal = nextCustomGoals.find((item) => item.id === id);
    setCustomGoals(nextCustomGoals);

    // A theme change (including a name that infers a different theme) moves the
    // row to another section and unmounts its editor. Persist the complete,
    // latest list now instead of depending on blur from that soon-removed input.
    if (previousGoal && updatedGoal && getCustomGoalGroup(previousGoal) !== getCustomGoalGroup(updatedGoal)) {
      void persistCustomGoalList(nextCustomGoals);
    }
  }

  function addCustomGoal() {
    if (pending || importPending || importerBusy || customGoalSavePending) return;
    setGoalNotice(null);
    const id = crypto.randomUUID();
    const nextCustomGoals = [...customGoals, { id, name: 'Novo indicador', target: 1, current: 0, icon: 'target' as const, group: 'other' as const, source: 'manual' as const, origin: 'manual' as const }];
    setCustomGoals(nextCustomGoals);
    setCustomGoalsDirty(true);
    setEditingCustomGoalId(id);
    void persistCustomGoalList(nextCustomGoals);
  }

  async function removeCustomGoal(id: string) {
    if (pending || importPending || importerBusy || customGoalSavePending) return;
    setGoalNotice(null);
    const nextCustomGoals = customGoals.filter((item) => item.id !== id);
    const result = await persistCustomGoalList(nextCustomGoals);
    if (result.status === 'saved') {
      setCustomGoals(nextCustomGoals);
      setEditingCustomGoalId((current) => current === id ? null : current);
    }
  }

  async function removeCustomGoalSession(group: CustomGoalGroup, label: string) {
    if (pending || importPending || importerBusy || customGoalSavePending) return;
    const sessionGoals = customGoals.filter((goal) => getCustomGoalGroup(goal) === group);
    if (sessionGoals.length === 0) return;
    const confirmed = window.confirm(`Excluir a sessão “${label}” e os ${sessionGoals.length} indicadores personalizados dela neste ciclo? Essa ação não apaga as metas padrão.`);
    if (!confirmed) return;

    const nextCustomGoals = removeCustomGoalsByGroup(customGoals, group);
    const result = await persistCustomGoalList(nextCustomGoals);
    if (result.status === 'saved') {
      setCustomGoals(nextCustomGoals);
      setEditingCustomGoalId((current) => sessionGoals.some((goal) => goal.id === current) ? null : current);
    }
  }

  const customGoalsByGroup = groupCustomGoals(customGoals);
  const busy = pending || importPending || importerBusy || customGoalSavePending;
  const message = goalNotice ?? state;
  // The save button follows the person only while there is something to save.
  const unsaved = customGoalsDirty || JSON.stringify(draft) !== JSON.stringify(goalDraftFromRecord(goal))
    || (kind === 'MONTHLY' && monthlyStartDayDraft !== String(monthlyStartDay));
  const cycleName = kind === 'WEEKLY' ? 'semanal' : 'mensal';

  // What is used now and then; each person sees only what they can use.
  const menu: MenuItem[] = [
    ...(canEdit ? [
      { label: 'Importar metas de PDF', onSelect: () => setImporterOpen(true) },
      { label: 'Importar resultados (PDF)', onSelect: () => router.push('/relatorios#importar') }
    ] : []),
    { label: 'Ver relatórios', onSelect: () => router.push('/relatorios') },
    // Removes only what came from a PDF; standard and typed goals stay.
    ...(canEdit && customGoals.some((customGoal) => customGoal.origin === 'pdf') ? [{ label: 'Voltar ao padrão', onSelect: () => void restoreDefaultGoals() }] : []),
    ...(canEdit ? [{ label: 'Encerrar ciclo', onSelect: closeCycle }] : [])
  ];

  const customRow = (customGoal: CustomGoalMetric, index: number) => <CustomGoalMetricRow
    key={customGoal.id}
    goal={customGoal}
    index={index}
    actuals={actuals}
    importedCurrent={customActuals[customGoal.id]}
    canEdit={canEdit}
    isEditing={editingCustomGoalId === customGoal.id}
    disabled={busy}
    onToggle={() => setEditingCustomGoalId((current) => current === customGoal.id ? null : customGoal.id)}
    onChange={(changes) => updateCustomGoal(customGoal.id, changes)}
    onCommit={commitCustomGoal}
    onRemove={() => void removeCustomGoal(customGoal.id)}
  />;

  // noValidate: the server says what is wrong in words, and nothing stored blocks the save.
  return <>
  <form action={formAction} noValidate className="space-y-4" onSubmit={(event) => {
    const bad = [...event.currentTarget.querySelectorAll<HTMLInputElement>('input.goal-target-number[type="number"]')].filter((input) => input.validity.badInput).map((input) => input.name);
    setUnreadable(bad);
    if (!bad.length) return;
    event.preventDefault();
    setGoalNotice({ status: 'error', message: 'Nada foi salvo. Corrija o campo marcado.' });
  }}>
    <input type="hidden" name="customGoals" value={JSON.stringify(customGoals)} />

    {canEdit && <div hidden={!importerOpen} className="relative">
      <GoalImporter key={importerRevision} disabled={importPending || customGoalSavePending || pending} onActivityChange={setImporterBusy} onApply={applyImportedSuggestions} />
      <Button variant="quiet" className="mt-1" disabled={importerBusy} onClick={() => setImporterOpen(false)}><XIcon size={14} aria-hidden="true" />Fechar a importação</Button>
    </div>}

    <Card className="p-4 md:p-5">
      <section aria-label={kind === 'WEEKLY' ? 'Ciclo semanal atual' : 'Ciclo mensal atual'}>
        <div className="flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h2 className="text-headline font-semibold text-ink">{panelTitle}</h2>
            <p className="mt-0.5 text-caption text-ink-3">{dateFormatter.format(displayedPeriod.start)} a {dateFormatter.format(endLabel)} · {daysLabel}</p>
          </div>
          <Menu label={`Opções das metas ${kind === 'WEEKLY' ? 'semanais' : 'mensais'}`} items={menu} />
        </div>
        <div aria-hidden="true" className="mt-3 h-1 overflow-hidden rounded-full bg-surface-3">
          <span className="block h-full origin-left rounded-full bg-brand" style={{ transform: `scaleX(${progress.ratio})` }} />
        </div>
        <p className="mt-2 text-caption text-ink-3">{progress.percent}% do período percorrido{kind === 'WEEKLY' ? ' · virada automática às segundas-feiras' : ''}</p>

        {kind === 'MONTHLY' && canEdit && <label className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5 text-body text-ink">
          Dia de início do ciclo mensal
          <input aria-label="Dia de início do ciclo mensal" name="monthlyStartDay" type="number" inputMode="numeric" min="1" max="31" step="1" required value={monthlyStartDayDraft} onChange={(event) => setMonthlyStartDayDraft(event.target.value)} className={`${fieldClass} !w-24 tabular-nums`} />
          <span className="text-caption text-ink-3">O próximo ciclo vira no dia {monthlyStartDayDraft || monthlyStartDay}.</span>
        </label>}
        {kind === 'MONTHLY' && !canEdit && <p className="mt-1 text-caption text-ink-3">O ciclo mensal vira no dia {monthlyStartDay}.</p>}
      </section>
    </Card>

    {summary ? <Card className="p-4 md:p-5">
      <h2 className="mb-3 text-headline font-semibold text-ink">Como estamos</h2>
      {summary}
    </Card> : null}

    <section aria-labelledby={`custom-goals-heading-${kind}`} className="space-y-3 pt-2">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          <h2 id={`custom-goals-heading-${kind}`} className="text-title font-semibold text-ink">{canEdit ? 'Editar metas' : 'Metas do ciclo'}</h2>
          <p className="mt-0.5 text-caption text-ink-3">{canEdit ? 'Deixe em branco o que não tiver meta. Só dono e gestor alteram.' : 'Só dono e gestor alteram as metas.'}</p>
        </div>
        {canEdit && <Button variant="quiet" onClick={addCustomGoal} disabled={customGoals.length >= 30 || busy}><PlusIcon size={16} aria-hidden="true" />Adicionar indicador</Button>}
      </div>

      <div className="grid items-start gap-4 xl:grid-cols-3">
        {metricGroups.map(({ key, title, fields }) => <Card key={key} className="px-4 py-3">
          <h3 className="pb-1 pt-1 text-headline font-semibold text-ink">{title}</h3>
          <div className="divide-y divide-line">
            {fields.map((field) => {
              const money = isMoneyEntry(field.key, undefined);
              const target = draft[field.key] === '' ? null : money ? parseMoney(draft[field.key]) : Number(draft[field.key]);
              const written = target === null || !Number.isFinite(target) ? null : formatGoalValue(field.key, target);
              return <div key={field.key} className="grid grid-cols-[minmax(0,1fr)_minmax(0,9.5rem)] items-center gap-3 py-3">
                <div className="min-w-0">
                  <span className="block text-body font-medium text-ink">{field.label}</span>
                  <p aria-label={`${field.label}: ${formatGoalValue(field.key, actuals[field.key])} de ${written ?? 'meta não definida'}`} className="text-caption tabular-nums text-ink-3 [overflow-wrap:anywhere]">Atual: {formatGoalValue(field.key, actuals[field.key])}</p>
                  {money && written ? <p className="text-caption tabular-nums text-ink-3 [overflow-wrap:anywhere]">Meta: {formatMoney(target!)}</p> : null}
                </div>
                {canEdit ? <div className="min-w-0"><input
                  aria-invalid={unreadable.includes(field.key) || undefined}
                  aria-describedby={unreadable.includes(field.key) ? `${kind}-${field.key}-error` : undefined}
                  aria-label={`Meta para ${field.label.toLowerCase()}`}
                  name={field.key}
                  type={money ? 'text' : 'number'}
                  inputMode="decimal"
                  min={field.min}
                  step={field.step}
                  {...('max' in field ? { max: field.max } : {})}
                  value={draft[field.key]}
                  onChange={(event) => { setGoalNotice(null); setUnreadable((current) => current.filter((name) => name !== field.key)); setDraft((current) => ({ ...current, [field.key]: event.target.value })); }}
                  placeholder="Sem meta"
                  className={`goal-target-number ${fieldClass} text-right tabular-nums`}
                />
                  {unreadable.includes(field.key) ? <p id={`${kind}-${field.key}-error`} className="mt-1 text-caption text-danger">Escreva só números.</p> : null}
                </div> : <span className="text-right text-body font-semibold tabular-nums text-ink [overflow-wrap:anywhere]">{written ?? 'Sem meta'}</span>}
              </div>;
            })}
            {customGoalsByGroup[key].map(customRow)}
          </div>
        </Card>)}
        {customGoalGroupKeys.filter((key): key is Exclude<CustomGoalGroup, 'prospecting' | 'progress' | 'revenue'> => !primaryGroupKeys.has(key) && customGoalsByGroup[key].length > 0).map((groupKey) => {
          const { label } = customGoalGroups[groupKey];
          return <Card key={groupKey} className="px-4 py-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h3 className="text-headline font-semibold text-ink">{label}</h3>
              {canEdit && <button type="button" aria-label={`Excluir sessão ${label}`} title={`Excluir todos os indicadores personalizados de ${label}`} disabled={busy} onClick={() => void removeCustomGoalSession(groupKey, label)} className="inline-flex min-h-tap items-center gap-1.5 rounded-control px-2 text-caption font-semibold text-danger hover:bg-danger/10 disabled:opacity-45 desk:min-h-9">
                <TrashIcon size={14} aria-hidden="true" />Excluir sessão
              </button>}
            </div>
            <div className="divide-y divide-line">{customGoalsByGroup[groupKey].map(customRow)}</div>
          </Card>;
        })}
      </div>
      {canEdit ? <div className={`flex flex-wrap items-center justify-between gap-3 rounded-card p-3 ${unsaved ? 'material-sheet sticky bottom-[calc(env(safe-area-inset-bottom)+5.75rem)] z-10 shadow-float md:bottom-4' : 'bg-surface-1'}`}>
        <p role="status" aria-live="polite" className={`min-w-0 flex-1 text-caption ${message.status === 'error' ? 'text-danger' : message.status === 'saved' ? 'text-success' : 'text-ink-3'}`}>
          {message.message || 'Os resultados deste ciclo também aparecem no painel e nos relatórios.'}
        </p>
        {/* Leaving an indicator field saves it on the press itself; that must not swallow the press. */}
        <Button type="submit" variant="primary" disabled={pending || importPending || importerBusy}>
          {importPending ? 'Salvando alterações…' : pending || importerBusy ? 'Salvando metas…' : 'Salvar metas'}
        </Button>
      </div> : null}
    </section>
  </form>
  <Sheet
    open={cycleConfirmationOpen}
    onClose={() => { if (!cycleClosePending) setCycleConfirmationOpen(false); }}
    title={`Encerrar ciclo ${cycleName}?`}
    description={kind === 'WEEKLY'
      ? 'As metas e os resultados deste ciclo serão arquivados. Um novo ciclo vazio começará agora.'
      : 'As metas e os resultados deste ciclo serão arquivados. Um novo ciclo vazio começará hoje e virará no mesmo dia do próximo mês.'}
  >
    {cycleCloseError ? <p role="alert" className="mt-3 text-body text-danger">{cycleCloseError}</p> : null}
    <div className="mt-5 grid gap-2 sm:grid-cols-2">
      <Button disabled={cycleClosePending} onClick={() => setCycleConfirmationOpen(false)}>Cancelar</Button>
      <Button variant="danger" disabled={cycleClosePending} onClick={() => void confirmCycleClose()}>{cycleClosePending ? 'Encerrando…' : 'Encerrar ciclo'}</Button>
    </div>
  </Sheet>
  </>;
}
