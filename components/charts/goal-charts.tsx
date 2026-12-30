import { CheckCircleIcon, ClockIcon, TrendUpIcon, WarningIcon } from '@phosphor-icons/react/dist/ssr';

import { getGoalPace } from '@/lib/dashboard-charts';
import { conversionAbove100, formatGoalValue } from '@/lib/goal-format';
import type { GoalMetricKey, GoalProgressByMetric } from '@/lib/metrics';
import { RingKey, Rings } from './rings';

export const goalMetricLabels: Record<GoalMetricKey, string> = {
  approaches: 'Abordagens', interests: 'Interesses', meetings: 'Reuniões', proposalsSent: 'Propostas enviadas',
  sales: 'Vendas', revenue: 'Receita', mrr: 'Mensalidade (MRR)', followUpsCompleted: 'Retornos', conversionRate: 'Conversão'
};

// The first three with a goal take the large concentric rings.
const order: GoalMetricKey[] = ['revenue', 'approaches', 'meetings', 'sales', 'mrr', 'interests', 'proposalsSent', 'followUpsCompleted', 'conversionRate'];

const statuses = {
  DONE: { text: 'Meta batida', tone: 'text-success', Icon: CheckCircleIcon },
  ON_TRACK: { text: 'No ritmo', tone: 'text-info', Icon: TrendUpIcon },
  BEHIND: { text: 'Atrás do ritmo', tone: 'text-warning', Icon: WarningIcon },
  BELOW: { text: 'Abaixo da meta', tone: 'text-warning', Icon: WarningIcon },
  ENDED: { text: 'Prazo encerrado', tone: 'text-danger', Icon: ClockIcon }
} as const;

const points = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 });

/** How every goal of one period is going, in rings and in words. */
export function GoalCharts({ progress, hasApproaches, elapsed, daysLeft, showTime = true, compact = false }: {
  progress: GoalProgressByMetric;
  hasApproaches: boolean;
  elapsed: number;
  daysLeft: number;
  /** Off where the period is already written right above. */
  showTime?: boolean;
  /** Only the three main goals in view; the rest opens on demand. */
  compact?: boolean;
}) {
  const known = (key: GoalMetricKey) => key !== 'conversionRate' || hasApproaches || progress[key].reported === true;
  const goals = order.filter((key) => progress[key].target !== null).map((key) => {
    const { actual, ratio } = progress[key];
    const target = progress[key].target!;
    // A rate does not accumulate over the period, so it has no daily pace.
    const pace = key === 'conversionRate' ? null : getGoalPace(actual, target, elapsed, daysLeft);
    const reached = actual >= target && known(key);
    const status = reached ? 'DONE' as const : daysLeft === 0 ? 'ENDED' as const : pace ? pace.status : 'BELOW' as const;
    const share = known(key) ? ratio ?? actual / target : 0;
    const beyond = actual - target;
    const detail = reached && beyond > 0
      ? key === 'conversionRate' ? `${points.format(beyond)} pontos acima da meta` : `${formatGoalValue(key, beyond)} acima da meta`
      : pace && pace.remaining > 0 && daysLeft > 0 ? `faltam ${formatGoalValue(key, pace.remaining)}, ${formatGoalValue(key, pace.perDay)} por dia` : null;
    // Where the goal should be today; a finished period or a rate has none.
    const expected = pace && daysLeft > 0 ? pace.expected : null;
    const today = expected === null ? null : formatGoalValue(key, key === 'revenue' || key === 'mrr' ? expected : Math.round(expected));
    return { key, target, actual, share, status: statuses[status], detail, mark: expected === null ? null : elapsed, today };
  });
  const main = goals.slice(0, 3);
  const others = goals.slice(3);
  const free = order.filter((key) => progress[key].target === null);

  const words = (goal: (typeof goals)[number]) => {
    const { Icon, text, tone } = goal.status;
    return <>
      <span className="block text-headline font-semibold tabular-nums text-ink [overflow-wrap:anywhere]">
        {known(goal.key) ? formatGoalValue(goal.key, goal.actual) : '—'} <span className="font-normal text-ink-3">de {formatGoalValue(goal.key, goal.target)}</span>
      </span>
      <span className="flex items-start gap-1.5 text-caption text-ink-2">
        <Icon size={14} weight="fill" className={`mt-0.5 shrink-0 ${tone}`} aria-hidden="true" />
        <span className="min-w-0 [overflow-wrap:anywhere]">{`${known(goal.key) ? `${Math.round(goal.share * 100)}%` : '—'} · ${text}`}</span>
      </span>
      {goal.detail ? <span className="block text-caption text-ink-3 [overflow-wrap:anywhere]">{goal.detail}</span> : null}
      {goal.today ? <span className="sr-only">Ritmo de hoje: {goal.today}</span> : null}
    </>;
  };

  const rest = <>
    {others.length > 0 ? <ul className="grid gap-4 border-t border-line pt-4 @lg:grid-cols-2 @3xl:grid-cols-3">
      {others.map((goal) => <li key={goal.key} className="flex items-start gap-3">
        <Rings size={40} width={6} rings={[{ ratio: goal.share, mark: goal.mark }]} className="mt-1" />
        <div className="min-w-0 flex-1">
          <span className="block text-caption font-semibold text-ink-3">{goalMetricLabels[goal.key]}</span>
          {words(goal)}
        </div>
      </li>)}
    </ul> : null}

    {free.length > 0 ? <dl className="grid grid-cols-2 gap-x-4 gap-y-3 border-t border-line pt-4 @md:grid-cols-3">
      {free.map((key) => <div key={key} className="min-w-0">
        <dt className="text-caption text-ink-3">{goalMetricLabels[key]} · Sem meta</dt>
        <dd className="text-headline font-semibold tabular-nums text-ink [overflow-wrap:anywhere]">{known(key) ? formatGoalValue(key, progress[key].actual) : '—'}</dd>
      </div>)}
    </dl> : null}
  </>;

  return <div className="@container flex flex-col gap-5">
    {showTime && <p className="text-caption text-ink-3">{Math.round(elapsed * 100)}% do período · {daysLeft} {daysLeft === 1 ? 'dia restante' : 'dias restantes'}</p>}

    {main.length > 0 ? <div className="flex flex-col items-center gap-5 @md:flex-row @md:items-center @md:gap-7">
      <Rings rings={main.map((goal) => ({ ratio: goal.share, mark: goal.mark }))} />
      <ul className="grid w-full min-w-0 flex-1 gap-4">
        {main.map((goal, index) => <li key={goal.key} className="flex items-start gap-3">
          <RingKey index={index} count={main.length} />
          <div className="min-w-0 flex-1">
            <span className="block text-caption font-semibold text-ink-3">{goalMetricLabels[goal.key]}</span>
            {words(goal)}
          </div>
        </li>)}
      </ul>
    </div> : <p className="text-body text-ink-3">Nenhuma meta definida neste período.</p>}

    {goals.some((goal) => goal.mark !== null) ? <p className="text-caption text-ink-3">O traço no anel marca o ritmo de hoje: onde a equipe deveria estar ({Math.round(elapsed * 100)}% da meta).</p> : null}

    {compact && others.length + free.length > 0 ? <details className="border-t border-line">
      <summary className="flex min-h-tap cursor-pointer items-center text-caption font-semibold text-brand-ink desk:min-h-9">Ver as outras {others.length + free.length} metas e indicadores</summary>
      <div className="flex flex-col gap-5 pt-1">{rest}</div>
    </details> : rest}

    {known('conversionRate') && progress.conversionRate.actual > 100 ? <p className="text-caption text-ink-3">{conversionAbove100}</p> : null}
  </div>;
}
