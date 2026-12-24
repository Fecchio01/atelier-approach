import type { DashboardTrendPoint } from '@/lib/dashboard-trend';
import { DashboardMotionSection } from '@/components/dashboard-motion-card';

type DashboardTrendChartProps = {
  data: DashboardTrendPoint[];
  periodLabel: string;
  /** Shown instead when the selected period has no movement yet. */
  fallback?: DashboardTrendPoint[];
};

const series = [
  { key: 'approaches', label: 'Abordagens', color: '#7a9e12' },
  { key: 'interests', label: 'Interesses', color: '#3987e5' }
] as const;

const sum = (data: DashboardTrendPoint[], key: 'approaches' | 'interests') => data.reduce((total, point) => total + point[key], 0);

export function DashboardTrendChart({ data, periodLabel, fallback = [] }: DashboardTrendChartProps) {
  const periodIsEmpty = sum(data, 'approaches') + sum(data, 'interests') === 0;
  const usesFallback = periodIsEmpty && sum(fallback, 'approaches') + sum(fallback, 'interests') > 0;
  const shown = usesFallback ? fallback : data;
  const empty = periodIsEmpty && !usesFallback;
  const peak = Math.max(0, ...shown.map((point) => Math.max(point.approaches, point.interests)));
  const maximum = Math.max(4, Math.ceil(peak / 4) * 4);
  const ticks = [4, 3, 2, 1, 0].map((step) => maximum / 4 * step);

  return <DashboardMotionSection className="rounded-xl border border-white/[0.08] bg-[var(--atelier-surface)] p-4 md:p-5" testId="dashboard-trend-motion" aria-labelledby="dashboard-trend-heading">
    <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h2 id="dashboard-trend-heading" className="text-base font-semibold tracking-tight text-white">Ritmo de prospecção</h2>
        <p className="mt-1 text-xs text-white/50">{usesFallback
          ? 'Sem movimentação nesta semana. Mostrando o ciclo mensal, semana a semana.'
          : `Abordagens e interesses · ${periodLabel.toLowerCase()}.`}</p>
      </div>
      <dl className="flex gap-5" aria-label="Legenda e totais do gráfico">
        {series.map(({ key, label, color }) => <div key={key}>
          <dt className="flex items-center gap-1.5 text-[11px] text-white/55"><span aria-hidden="true" className="size-2 rounded-sm" style={{ background: color }} />{label}</dt>
          <dd className="mt-0.5 text-2xl font-semibold tabular-nums text-white">{sum(shown, key)}</dd>
        </div>)}
      </dl>
    </div>

    <figure className="mt-6" aria-labelledby="dashboard-trend-heading">
      <div className="flex gap-2">
        <div aria-hidden="true" className="relative h-56 w-8 shrink-0 text-right text-[10px] tabular-nums text-white/35">
          {ticks.map((tick) => <span key={tick} className="absolute right-0 -translate-y-1/2" style={{ top: `${100 - tick / maximum * 100}%` }}>{tick}</span>)}
        </div>
        <div className="relative h-56 min-w-0 flex-1">
          {ticks.map((tick) => <span key={tick} aria-hidden="true" className={`absolute inset-x-0 border-t ${tick === 0 ? 'border-white/20' : 'border-white/[0.07]'}`} style={{ bottom: `${tick / maximum * 100}%` }} />)}
          <ol className="relative flex h-full items-stretch gap-1 sm:gap-3">
            {shown.map((point) => <li key={point.label} title={`${point.label}: ${point.approaches} abordagens, ${point.interests} interesses`}
              className="flex min-w-0 flex-1 items-end justify-center gap-0.5 rounded-t-md hover:bg-white/[0.04]">
              {series.map(({ key, color }) => <span key={key} aria-hidden="true" data-testid={`dashboard-${key}-column`} className="relative w-full max-w-9 rounded-t-[4px]"
                style={{ height: `${point[key] / maximum * 100}%`, background: color }}>
                {point[key] > 0 && <span className="absolute inset-x-0 -top-4 text-center text-[11px] font-semibold tabular-nums text-white">{point[key]}</span>}
              </span>)}
            </li>)}
          </ol>
          {empty && <p className="absolute inset-0 flex items-center justify-center text-sm text-white/45">Nenhuma movimentação registrada neste período.</p>}
        </div>
      </div>
      <ol aria-hidden="true" className="ml-10 mt-2 flex gap-1 sm:gap-3">
        {shown.map((point) => <li key={point.label} className="min-w-0 flex-1 text-center text-[10px] leading-tight text-white/50 sm:text-xs">
          {point.label.split(' ').map((part) => <span key={part} className="block overflow-hidden sm:inline sm:px-0.5">{part}</span>)}
        </li>)}
      </ol>
      <ul className="sr-only" aria-label="Dados do gráfico">
        {shown.map((point) => <li key={point.label}>{point.label}: {point.approaches} abordagens e {point.interests} interesses</li>)}
      </ul>
    </figure>
  </DashboardMotionSection>;
}
