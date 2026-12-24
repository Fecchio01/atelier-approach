import { CheckCircleIcon, TrendUpIcon, WarningIcon } from '@phosphor-icons/react/dist/ssr';

import { getGoalPace } from '@/lib/dashboard-charts';
import type { GoalMetricKey, GoalProgressByMetric } from '@/lib/metrics';

const metrics: Array<[GoalMetricKey, string]> = [
  ['approaches', 'Abordagens'], ['interests', 'Interesses'], ['meetings', 'Reuniões'], ['proposalsSent', 'Propostas'], ['sales', 'Vendas'],
  ['revenue', 'Receita'], ['mrr', 'MRR'], ['followUpsCompleted', 'Follow-ups'], ['conversionRate', 'Conversão']
];

// Full names do not fit under each column on a phone.
const shortLabels: Partial<Record<GoalMetricKey, string>> = {
  approaches: 'Abord.', interests: 'Inter.', meetings: 'Reun.', proposalsSent: 'Prop.', followUpsCompleted: 'Follow', conversionRate: 'Conv.'
};

const number = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 });
const money = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0, notation: 'compact' });
const format = (key: GoalMetricKey, value: number) => key === 'revenue' || key === 'mrr' ? money.format(value)
  : key === 'conversionRate' ? `${number.format(value)}%` : number.format(value);

const statusStyle = {
  DONE: { color: '#a7d81a', text: 'Meta batida', Icon: CheckCircleIcon },
  ON_TRACK: { color: '#3987e5', text: 'No ritmo', Icon: TrendUpIcon },
  BEHIND: { color: '#fbbf24', text: 'Atrás do ritmo', Icon: WarningIcon }
} as const;

/** One column per goal, all on the same "share of target" scale. */
export function GoalCharts({ progress, hasApproaches, elapsed, daysLeft }: {
  progress: GoalProgressByMetric;
  hasApproaches: boolean;
  elapsed: number;
  daysLeft: number;
}) {
  const known = (key: GoalMetricKey) => key !== 'conversionRate' || hasApproaches || progress[key].reported === true;
  const columns = metrics.filter(([key]) => progress[key].target !== null).map(([key, label]) => {
    const actual = progress[key].actual;
    const target = progress[key].target!;
    // A rate does not accumulate over the period, so it has no daily pace.
    const pace = key === 'conversionRate' ? null : getGoalPace(actual, target, elapsed, daysLeft);
    const status = pace ? pace.status : actual >= target ? 'DONE' as const : 'BEHIND' as const;
    return { key, label, actual, target, pace, status, share: known(key) ? actual / target : 0 };
  });
  const tiles = metrics.filter(([key]) => progress[key].target === null);

  return <div className="flex flex-col gap-4">
    <p className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 text-[11px] text-white/45">
      <span>{Math.round(elapsed * 100)}% do período · {daysLeft} {daysLeft === 1 ? 'dia restante' : 'dias restantes'}</span>
      <span className="flex flex-wrap items-center gap-x-3 gap-y-1">
        {Object.values(statusStyle).map(({ color, text, Icon }) => <span key={text} className="flex items-center gap-1"><Icon size={12} weight="fill" color={color} aria-hidden="true" />{text}</span>)}
        <span className="flex items-center gap-1"><span aria-hidden="true" className="w-4 border-t-2 border-dashed border-white/80" />ritmo de hoje</span>
      </span>
    </p>

    {columns.length > 0 && <figure aria-label="Quanto de cada meta já foi alcançado">
      <div className="flex gap-2">
        <div aria-hidden="true" className="relative mt-6 h-44 w-8 shrink-0 text-right text-[10px] tabular-nums text-white/35">
          {[100, 75, 50, 25, 0].map((tick) => <span key={tick} className="absolute right-0 -translate-y-1/2" style={{ top: `${100 - tick}%` }}>{tick}%</span>)}
        </div>
        <div className="relative min-w-0 flex-1 pt-6">
          <div aria-hidden="true" className="absolute inset-x-0 bottom-0 top-6">
            {[0, 25, 50, 75, 100].map((tick) => <span key={tick} className={`absolute inset-x-0 border-t ${tick === 0 ? 'border-white/20' : 'border-white/[0.07]'}`} style={{ bottom: `${tick}%` }} />)}
          </div>
          <ol className="relative flex h-44 items-end gap-2">
            {columns.map((column) => {
              const percent = Math.round(column.share * 100);
              const height = Math.min(100, column.share * 100);
              const summary = `${column.label}: ${known(column.key) ? format(column.key, column.actual) : '—'} de ${format(column.key, column.target)} (${percent}%)`
                + (column.pace && column.pace.remaining > 0 ? `. Faltam ${format(column.key, column.pace.remaining)}, ${format(column.key, column.pace.perDay)} por dia.` : '');
              return <li key={column.key} title={summary} aria-label={`${summary}. ${statusStyle[column.status].text}.`} className="relative flex h-full min-w-0 flex-1 justify-center rounded-t-md hover:bg-white/[0.04]">
                <span aria-hidden="true" className="absolute bottom-0 h-full w-full max-w-11 rounded-t-[4px] bg-white/[0.035]" />
                {column.share > 0 && <span aria-hidden="true" className="absolute bottom-0 w-full max-w-11 rounded-t-[4px]" style={{ height: `${Math.max(1.5, height)}%`, background: statusStyle[column.status].color }} />}
                <span aria-hidden="true" className="absolute text-xs font-semibold tabular-nums text-white" style={{ bottom: `calc(${height}% + 4px)` }}>{known(column.key) ? `${percent}%` : '—'}</span>
              </li>;
            })}
          </ol>
          {elapsed > 0 && <span aria-hidden="true" className="pointer-events-none absolute inset-x-0 top-6 h-44">
            <span className="absolute inset-x-0 border-t-2 border-dashed border-white/70" style={{ bottom: `${elapsed * 100}%` }} />
          </span>}
        </div>
      </div>
      <ol aria-hidden="true" className="ml-10 mt-2 flex gap-2">
        {columns.map((column) => <li key={column.key} className="flex min-w-0 flex-1 flex-col items-center text-center">
          <span className="w-full truncate text-[11px] text-white/70"><span className="sm:hidden">{shortLabels[column.key] ?? column.label}</span><span className="hidden sm:inline">{column.label}</span></span>
          <span className="whitespace-nowrap text-[11px] tabular-nums text-white/40"><strong className="font-semibold text-white">{known(column.key) ? format(column.key, column.actual) : '—'}</strong>/{format(column.key, column.target)}</span>
          {/* Status is never colour alone. */}
          {(() => { const { Icon, color } = statusStyle[column.status]; return <Icon className="mt-1" size={12} weight="fill" color={color} />; })()}
        </li>)}
      </ol>
    </figure>}

    {tiles.length > 0 && <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3">
      {tiles.map(([key, label]) => <div key={key} className="rounded-lg bg-white/[0.025] px-3 py-2">
        <dt className="truncate text-[11px] text-white/45">{label} · sem meta</dt>
        <dd className="mt-0.5 text-base font-semibold text-white">{known(key) ? format(key, progress[key].actual) : '—'}</dd>
      </div>)}
    </dl>}
  </div>;
}
