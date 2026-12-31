import type { GoalProgressByMetric } from '@/lib/metrics';
import { MotionProgressFill } from './motion-primitives';

const metrics = [
  ['approaches', 'Abordagens'],
  ['interests', 'Interesses'],
  ['meetings', 'Reuniões'],
  ['proposalsSent', 'Propostas enviadas'],
  ['sales', 'Vendas fechadas'],
  ['revenue', 'Receita de vendas'],
  ['mrr', 'Mensalidade (MRR)'],
  ['followUpsCompleted', 'Retornos concluídos'],
  ['conversionRate', 'Taxa de conversão']
] as const;

const number = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 });
const money = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 2 });

function formatMetric(key: typeof metrics[number][0], value: number, hasConversionRate: boolean) {
  if (key === 'conversionRate') return hasConversionRate ? `${number.format(value)}%` : '—';
  if (key === 'revenue' || key === 'mrr') return money.format(value);
  return number.format(value);
}

export function TeamGoalProgress({ progress, hasApproaches }: {
  progress: GoalProgressByMetric;
  hasApproaches: boolean;
}) {
  return <dl className="divide-y divide-line">
    {metrics.map(([key, label]) => {
      const item = progress[key];
      const ratioPercent = item.ratio === null ? null : Math.round(item.ratio * 100);
      const hasConversionRate = hasApproaches || (key === 'conversionRate' && item.reported === true);
      return <div key={key} className="py-2.5 first:pt-0 last:pb-0">
        <div className="flex flex-wrap items-baseline justify-between gap-x-3">
          <dt className="text-body text-ink-2">{label}</dt>
          <dd className="min-w-0 text-body font-semibold tabular-nums text-ink [overflow-wrap:anywhere]">{formatMetric(key, item.actual, hasConversionRate)} <span className="text-ink-4">/</span> {item.target === null ? <span className="font-normal text-ink-3">Sem meta</span> : formatMetric(key, item.target, true)}</dd>
        </div>
        {item.target !== null ? <div className="mt-1 flex items-center gap-3">
          <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-surface-3" role="progressbar" aria-label={`Progresso: ${label}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.min(ratioPercent ?? 0, 100)}>
            {ratioPercent !== null ? <MotionProgressFill value={Math.min(ratioPercent, 100)} className="h-full origin-left rounded-full bg-brand-ink" /> : null}
          </div>
          <span className="min-w-12 text-right text-caption tabular-nums text-ink-3">{ratioPercent === null ? '—' : `${ratioPercent}%`}</span>
        </div> : <div aria-hidden="true" className="mt-1 h-1.5 w-full rounded-full bg-surface-2" />}
      </div>;
    })}
  </dl>;
}
