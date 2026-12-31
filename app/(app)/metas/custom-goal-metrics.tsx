'use client';

import { useRef } from 'react';
import { PencilSimpleIcon, TrashIcon, XIcon } from '@phosphor-icons/react';

import { Rings } from '@/components/charts/rings';
import { fieldClass } from '@/components/ui';

import {
  customGoalGroupKeys, customGoalGroups, customGoalIconLabels, customGoalIcons, customGoalSourceLabels,
  getCustomGoalCurrent, getCustomGoalGroup, getCustomGoalIcon, inferCustomGoalGroup,
  type CustomGoalGroup, type CustomGoalIcon, type CustomGoalMetric, type CustomGoalSource
} from '@/lib/custom-goals';
import { MoneyInput } from '@/components/money-input';
import { isMoneyEntry } from '@/lib/company-fields';
import type { GoalMetricActuals } from '@/lib/metrics';

function formatValue(value: number, unit?: string) {
  if (!Number.isFinite(value)) return '—';
  const formatted = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 }).format(value);
  return unit === 'R$' ? `R$ ${formatted}` : `${formatted}${unit ? ` ${unit}` : ''}`;
}

export function CustomGoalMetricRow({
  goal,
  index,
  actuals,
  importedCurrent = 0,
  isEditing,
  disabled = false,
  canEdit = true,
  onToggle,
  onChange,
  onCommit,
  onRemove
}: {
  goal: CustomGoalMetric;
  index: number;
  actuals: GoalMetricActuals;
  importedCurrent?: number;
  isEditing: boolean;
  disabled?: boolean;
  canEdit?: boolean;
  onToggle: () => void;
  onChange: (changes: Partial<CustomGoalMetric>) => void;
  onCommit: (id: string, inferredGroup?: CustomGoalGroup) => void;
  onRemove: () => void;
}) {
  const icon = getCustomGoalIcon(goal);
  const group = getCustomGoalGroup(goal);
  const source = goal.source ?? 'manual';
  // Team totals already include imported results; only a manual value needs them added.
  const imported = source === 'manual' ? importedCurrent : 0;
  const current = getCustomGoalCurrent(goal, actuals) + imported;
  const targetValid = Number.isFinite(goal.target) && goal.target >= 0;
  const currentValid = Number.isFinite(current) && current >= 0;
  const percent = targetValid && currentValid
    ? goal.target === 0 ? (current === 0 ? 100 : 0) : Math.round(current / goal.target * 100)
    : 0;
  const progressWidth = Math.min(100, Math.max(0, percent));
  const share = targetValid && currentValid ? goal.target > 0 ? current / goal.target : current === 0 ? 1 : 0 : 0;
  const goalLabel = goal.name || `Indicador ${index + 1}`;
  const shouldInferGroupOnCommit = useRef<boolean | null>(null);

  function updateGoal(changes: Partial<CustomGoalMetric>) {
    if ('name' in changes || 'unit' in changes) {
      if (shouldInferGroupOnCommit.current === null) {
        shouldInferGroupOnCommit.current = getCustomGoalGroup(goal) === inferCustomGoalGroup(goal.name, goal.unit);
      }
      onChange(changes);
      return;
    }

    if ('group' in changes) {
      const nextGroup = changes.group ?? getCustomGoalGroup(goal);
      shouldInferGroupOnCommit.current = nextGroup === inferCustomGoalGroup(goal.name, goal.unit);
    }
    onChange(changes);
  }

  const actionClass = 'inline-flex min-h-tap items-center gap-1.5 rounded-control px-2 text-caption font-semibold disabled:opacity-45 desk:min-h-9';

  return <div className="py-3" onBlur={(event) => {
    const nextFocus = event.relatedTarget;
    if (!(nextFocus instanceof Node) || !event.currentTarget.contains(nextFocus)) {
      const inferredGroup = shouldInferGroupOnCommit.current ? inferCustomGoalGroup(goal.name, goal.unit) : undefined;
      shouldInferGroupOnCommit.current = null;
      onCommit(goal.id, inferredGroup);
    }
  }}>
    <div className="flex items-start gap-3">
      <div role="progressbar" aria-label={`Progresso de ${goalLabel}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={progressWidth} aria-valuetext={`${percent}% da meta`} className="mt-0.5">
        <Rings size={40} width={6} rings={[{ ratio: share }]} />
      </div>
      <div className="min-w-0 flex-1">
        <span className="block text-body font-medium text-ink [overflow-wrap:anywhere]">{goalLabel}</span>
        <p aria-label={`${goalLabel}: ${formatValue(current, goal.unit)} de ${formatValue(goal.target, goal.unit)}`} className="text-body tabular-nums text-ink-3 [overflow-wrap:anywhere]">
          <strong className="font-semibold text-ink">{formatValue(current, goal.unit)}</strong> de {formatValue(goal.target, goal.unit)} · {percent}%
        </p>
        <span className="block text-caption text-ink-3">{imported > 0 ? 'Funil / progresso · inclui resultado do PDF' : source === 'manual' ? 'Progresso manual' : `Funil · ${customGoalSourceLabels[source]}`}</span>
        {canEdit && <div className="-ml-2 flex flex-wrap gap-1">
          <button type="button" aria-label={`${isEditing ? 'Fechar edição de' : 'Editar'} ${goalLabel}`} aria-expanded={isEditing} aria-controls={`custom-goal-edit-${goal.id}`} disabled={disabled} onClick={onToggle} className={`${actionClass} text-brand-ink hover:bg-brand-soft`}>
            {isEditing ? <XIcon size={14} aria-hidden="true" /> : <PencilSimpleIcon size={14} aria-hidden="true" />}<span>{isEditing ? 'Concluir' : 'Editar'}</span>
          </button>
          <button type="button" aria-label={`Excluir indicador ${goalLabel}`} title={`Excluir indicador ${goalLabel}`} disabled={disabled} onClick={onRemove} className={`${actionClass} text-danger hover:bg-danger/10`}>
            <TrashIcon size={14} aria-hidden="true" /><span>Excluir</span>
          </button>
        </div>}
      </div>
    </div>

    {isEditing && <div id={`custom-goal-edit-${goal.id}`} className="mt-3 border-t border-line pt-3">
      <div className="flex items-start gap-3">
        <div className="grid min-w-0 flex-1 gap-3">
          <label className="grid min-w-0 gap-1 text-caption text-ink-3">
            Nome do indicador
            <input aria-label={`Nome do indicador ${index + 1}`} disabled={disabled} maxLength={80} value={goal.name} onChange={(event) => updateGoal({ name: event.target.value })} placeholder="Ex.: Carros entregues" className={fieldClass} />
          </label>
          <label className="grid gap-1 text-caption text-ink-3">
            Tema
            <select aria-label={`Tema do indicador ${index + 1}`} disabled={disabled} value={group} onChange={(event) => updateGoal({ group: event.target.value as CustomGoalGroup })} className={fieldClass}>
              {customGoalGroupKeys.map((key) => <option key={key} value={key}>{customGoalGroups[key].label}</option>)}
            </select>
          </label>
          <label className="grid min-w-0 gap-1 text-caption text-ink-3">
            Ícone
            <select aria-label={`Ícone do indicador ${index + 1}`} disabled={disabled} value={icon} onChange={(event) => updateGoal({ icon: event.target.value as CustomGoalIcon })} className={fieldClass}>
              {customGoalIcons.map((key) => <option key={key} value={key}>{customGoalIconLabels[key]}</option>)}
            </select>
          </label>
          <label className="grid gap-1 text-caption text-ink-3">
            Unidade (opcional)
            <input aria-label={`Unidade do indicador ${index + 1}`} disabled={disabled} maxLength={24} value={goal.unit ?? ''} onChange={(event) => updateGoal({ unit: event.target.value })} placeholder="unidades, R$, %" className={fieldClass} />
          </label>
          <label className="grid min-w-0 gap-1 text-caption text-ink-3">
            Origem do progresso
            <select aria-label={`Origem do indicador ${index + 1}`} disabled={disabled} value={source} onChange={(event) => updateGoal({ source: event.target.value as CustomGoalSource })} className={fieldClass}>
              {Object.entries(customGoalSourceLabels).map(([key, label]) => <option key={key} value={key}>{key === 'manual' ? label : `Funil · ${label}`}</option>)}
            </select>
          </label>
          <div className="grid grid-cols-2 gap-2">
            <label className="grid min-w-0 gap-1 text-caption text-ink-3">
              Meta
              {isMoneyEntry(null, goal.unit) ? <MoneyInput aria-label={`Meta do indicador ${index + 1}`} disabled={disabled} value={targetValid ? goal.target : Number.NaN} onValue={(target) => updateGoal({ target })} className={`goal-target-number ${fieldClass}`} /> : <input aria-label={`Meta do indicador ${index + 1}`} disabled={disabled} type="number" inputMode="decimal" min="0" step="any" value={targetValid ? goal.target : ''} onChange={(event) => updateGoal({ target: event.target.value === '' ? Number.NaN : Number(event.target.value) })} className={`goal-target-number ${fieldClass}`} />}
            </label>
            <label className="grid min-w-0 gap-1 text-caption text-ink-3">
              Progresso
              {isMoneyEntry(null, goal.unit) ? <MoneyInput aria-label={`Progresso do indicador ${index + 1}`} disabled={disabled || source !== 'manual'} value={currentValid ? current : Number.NaN} onValue={(value) => updateGoal({ current: value })} className={`goal-target-number ${fieldClass}`} /> : <input aria-label={`Progresso do indicador ${index + 1}`} type="number" inputMode="decimal" min="0" step="any" disabled={disabled || source !== 'manual'} value={currentValid ? current : ''} onChange={(event) => updateGoal({ current: event.target.value === '' ? Number.NaN : Number(event.target.value) })} className={`goal-target-number ${fieldClass}`} />}
            </label>
          </div>
        </div>
      </div>
      {source !== 'manual' && <p className="mt-3 text-caption text-ink-3">Atualizado pelo funil neste ciclo. Seu progresso manual fica guardado ao trocar a origem.</p>}
    </div>}
  </div>;
}
