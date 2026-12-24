import { CheckCircleIcon, TrendUpIcon, WarningIcon } from '@phosphor-icons/react/dist/ssr';

import { getGoalPace, type GoalPace } from '@/lib/dashboard-charts';
import type { GoalMetricKey, GoalProgressByMetric } from '@/lib/metrics';

const ringMetrics: Array<[GoalMetricKey, string]> = [
  ['approaches', 'Abordagens'], ['interests', 'Interesses'], ['meetings', 'Reuniões'], ['sales', 'Vendas']
];
const barMetrics: Array<[GoalMetricKey, string]> = [
  ['followUpsCompleted', 'Follow-ups concluídos'], ['proposalsSent', 'Propostas enviadas'], ['revenue', 'Receita de vendas'],
  ['mrr', 'MRR'], ['conversionRate', 'Taxa de conversão']
];

const number = new Intl.NumberFormat('pt-BR', { maximumFractionDigits: 2 });
const money = new Intl.NumberFormat('pt-BR', { style: 'currency', currency: 'BRL', maximumFractionDigits: 0 });
const format = (key: GoalMetricKey, value: number) => key === 'revenue' || key === 'mrr' ? money.format(value)
  : key === 'conversionRate' ? `${number.format(value)}%` : number.format(value);

const statusStyle = {
  DONE: { color: '#a7d81a', text: 'Meta batida', Icon: CheckCircleIcon },
  ON_TRACK: { color: '#7a9e12', text: 'No ritmo', Icon: TrendUpIcon },
  BEHIND: { color: '#fbbf24', text: 'Atrás do ritmo', Icon: WarningIcon }
} as const;

const radius = 40;
const circumference = 2 * Math.PI * radius;

function Ring({ label, actual, target, pace, elapsed }: { label: string; actual: number; target: number; pace: GoalPace; elapsed: number }) {
  const { color, text, Icon } = statusStyle[pace.status];
  const share = Math.min(1, actual / target);
  const angle = elapsed * 2 * Math.PI - Math.PI / 2;
  const tooltip = `${label}: ${number.format(actual)} de ${number.format(target)}. O ritmo para hoje seria ${number.format(Math.round(pace.expected))}.`;
  return <li className="flex min-w-0 flex-col items-center rounded-xl bg-white/[0.025] px-2 py-3 text-center" title={tooltip}>
    <div className="relative size-[104px]" role="img" aria-label={tooltip}>
      <svg viewBox="0 0 104 104" className="size-full" aria-hidden="true">
        <circle cx="52" cy="52" r={radius} fill="none" stroke="rgba(255,255,255,0.09)" strokeWidth="9" />
        {share > 0 && <circle cx="52" cy="52" r={radius} fill="none" stroke={color} strokeWidth="9" strokeLinecap="round"
          strokeDasharray={`${share * circumference} ${circumference}`} transform="rotate(-90 52 52)" />}
        {/* Tick: where the ring should be today. */}
        {pace.status !== 'DONE' && <line x1={52 + Math.cos(angle) * 35} y1={52 + Math.sin(angle) * 35}
          x2={52 + Math.cos(angle) * 45} y2={52 + Math.sin(angle) * 45} stroke="#f4f5f5" strokeWidth="2" strokeLinecap="round" />}
      </svg>
      <span className="absolute inset-0 flex flex-col items-center justify-center leading-none">
        <strong className="text-2xl font-semibold tracking-tight text-white">{number.format(actual)}</strong>
        <span className="mt-1 text-[11px] text-white/45">de {number.format(target)}</span>
      </span>
    </div>
    <span className="mt-2 text-xs font-medium text-white/80">{label}</span>
    <span className="mt-1 flex items-center gap-1 text-[11px] text-white/60"><Icon size={13} weight="fill" color={color} aria-hidden="true" />{text}</span>
    <span className="mt-0.5 min-h-4 text-[11px] text-white/40">{pace.remaining === 0 ? '' : `faltam ${number.format(pace.remaining)}${pace.perDay < pace.remaining ? ` · ${number.format(pace.perDay)}/dia` : ''}`}</span>
  </li>;
}

export function GoalCharts({ progress, hasApproaches, elapsed, daysLeft }: {
  progress: GoalProgressByMetric;
  hasApproaches: boolean;
  elapsed: number;
  daysLeft: number;
}) {
  const rings = ringMetrics.filter(([key]) => progress[key].target !== null);
  const rest = [...ringMetrics, ...barMetrics].filter(([key]) => !rings.some(([ring]) => ring === key));
  const known = (key: GoalMetricKey) => key !== 'conversionRate' || hasApproaches || progress[key].reported === true;
  const bars = rest.filter(([key]) => progress[key].target !== null);
  const tiles = rest.filter(([key]) => progress[key].target === null);

  return <div className="flex flex-col gap-3">
    <p className="flex items-center justify-between gap-3 text-[11px] text-white/45">
      <span>{Math.round(elapsed * 100)}% do período · {daysLeft} {daysLeft === 1 ? 'dia restante' : 'dias restantes'}</span>
      <span className="flex items-center gap-1.5"><span aria-hidden="true" className="h-3 w-0.5 rounded bg-white/90" />onde deveria estar hoje</span>
    </p>
    {rings.length > 0 && <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      {rings.map(([key, label]) => <Ring key={key} label={label} actual={progress[key].actual} target={progress[key].target!} elapsed={elapsed}
        pace={getGoalPace(progress[key].actual, progress[key].target!, elapsed, daysLeft)} />)}
    </ul>}
    {bars.map(([key, label]) => {
      const { actual, target } = progress[key];
      // A rate does not accumulate over the period, so it has no daily pace.
      const marker = key === 'conversionRate' ? null : elapsed;
      const status = actual >= target! ? 'DONE' : marker === null ? 'ON_TRACK' : getGoalPace(actual, target!, elapsed, daysLeft).status;
      const scale = Math.max(target!, actual);
      return <div key={key} className="grid gap-1.5" title={`${label}: ${known(key) ? format(key, actual) : '—'} de ${format(key, target!)}`}>
        <p className="flex items-baseline justify-between gap-3 text-xs">
          <span className="text-white/70">{label}</span>
          <span className="tabular-nums text-white/45"><strong className="text-sm font-semibold text-white">{known(key) ? format(key, actual) : '—'}</strong> / {format(key, target!)}</span>
        </p>
        <div className="relative h-2.5 rounded-full bg-white/[0.08]" role="progressbar" aria-label={`Progresso: ${label}`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(Math.min(1, actual / target!) * 100)}>
          {known(key) && actual > 0 && <span className="absolute inset-y-0 left-0 rounded-full" style={{ width: `${actual / scale * 100}%`, background: statusStyle[status].color }} />}
          {marker !== null && <span aria-hidden="true" className="absolute -inset-y-0.5 w-0.5 rounded bg-white/90" style={{ left: `${Math.min(99.5, marker * target! / scale * 100)}%` }} />}
          {/* Past the target, mark where the target was. */}
          {actual > target! && <span aria-hidden="true" className="absolute inset-y-0 w-0.5 bg-[var(--atelier-surface)]" style={{ left: `${target! / scale * 100}%` }} />}
        </div>
      </div>;
    })}
    {tiles.length > 0 && <dl className="grid grid-cols-2 gap-2 sm:grid-cols-3">
      {tiles.map(([key, label]) => <div key={key} className="rounded-lg bg-white/[0.025] px-3 py-2">
        <dt className="truncate text-[11px] text-white/45">{label} · sem meta</dt>
        <dd className="mt-0.5 text-base font-semibold text-white">{known(key) ? format(key, progress[key].actual) : '—'}</dd>
      </div>)}
    </dl>}
  </div>;
}
