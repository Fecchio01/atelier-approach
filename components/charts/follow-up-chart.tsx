import type { DayCount } from '@/lib/dashboard-charts';

const done = '#7a9e12';
const scheduled = '#3987e5';

/** Last week's completed follow-ups and next week's scheduled ones on one timeline. */
export function FollowUpChart({ overdue, today, completed, upcoming }: { overdue: number; today: number; completed: DayCount[]; upcoming: DayCount[] }) {
  // The last day of "completed" is today, which also holds what is still due.
  const days = [
    ...completed.map((day, index) => ({ ...day, done: day.count, scheduled: index === completed.length - 1 ? today : 0, isToday: index === completed.length - 1 })),
    ...upcoming.map((day) => ({ ...day, done: 0, scheduled: day.count, isToday: false }))
  ];
  const maximum = Math.max(1, ...days.map((day) => day.done + day.scheduled));
  const completedTotal = completed.reduce((sum, day) => sum + day.count, 0);
  const upcomingTotal = upcoming.reduce((sum, day) => sum + day.count, 0);
  const empty = completedTotal + upcomingTotal + today === 0;

  return <div className="mt-4 flex flex-1 flex-col">
    <dl className="grid grid-cols-2 gap-2 sm:grid-cols-4">
      {[
        { label: 'Em atraso', value: overdue, color: '#fb7185' },
        { label: 'Para hoje', value: today, color: 'var(--atelier-green)' },
        { label: 'Próximos 7 dias', value: upcomingTotal, color: scheduled },
        { label: 'Feitos em 7 dias', value: completedTotal, color: done }
      ].map((item) => <div key={item.label} className="rounded-lg bg-white/[0.025] px-3 py-2">
        <dt className="flex items-center gap-1.5 text-[11px] text-white/50"><span aria-hidden="true" className="size-2 shrink-0 rounded-full" style={{ background: item.color }} /><span className="truncate">{item.label}</span></dt>
        <dd className={`mt-0.5 text-2xl font-semibold tabular-nums ${item.value ? 'text-white' : 'text-white/30'}`}>{item.value}</dd>
      </div>)}
    </dl>

    {empty ? <p className="mt-4 flex flex-1 items-center justify-center rounded-lg border border-dashed border-white/10 p-6 text-center text-sm text-white/45">Nenhum follow-up feito nos últimos 7 dias nem marcado para os próximos.</p>
      : <figure className="mt-4 flex flex-1 flex-col" aria-label="Follow-ups feitos e agendados por dia">
        <p className="flex gap-4 text-[11px] text-white/50">
          <span className="flex items-center gap-1.5"><span aria-hidden="true" className="size-2 rounded-sm" style={{ background: done }} />Feitos</span>
          <span className="flex items-center gap-1.5"><span aria-hidden="true" className="size-2 rounded-sm" style={{ background: scheduled }} />Agendados</span>
        </p>
        <ol className="mt-2 flex min-h-48 flex-1 items-stretch gap-1 border-b border-white/20">
          {days.map((day) => {
            const total = day.done + day.scheduled;
            const description = `${day.label}: ${day.done} feito${day.done === 1 ? '' : 's'}, ${day.scheduled} agendado${day.scheduled === 1 ? '' : 's'}`;
            return <li key={day.key} title={description} aria-label={description}
              className={`flex min-w-0 flex-1 flex-col rounded-t-md pt-5 hover:bg-white/[0.04] ${day.isToday ? 'bg-white/[0.05]' : ''}`}>
              <span aria-hidden="true" className="relative min-h-0 flex-1">
                <span className="absolute inset-x-0 bottom-0 mx-auto flex max-w-7 flex-col justify-end gap-0.5" style={{ height: `${total / maximum * 100}%` }}>
                  {total > 0 && <span className="absolute inset-x-0 -top-4 text-center text-[11px] font-semibold tabular-nums text-white">{total}</span>}
                  {day.scheduled > 0 && <span className="block rounded-t-[4px]" style={{ flexGrow: day.scheduled, flexBasis: 0, minHeight: 3, background: scheduled }} />}
                  {day.done > 0 && <span className={`block ${day.scheduled ? '' : 'rounded-t-[4px]'}`} style={{ flexGrow: day.done, flexBasis: 0, minHeight: 3, background: done }} />}
                </span>
              </span>
            </li>;
          })}
        </ol>
        <ol aria-hidden="true" className="mt-1.5 flex gap-1">
          {days.map((day) => <li key={day.key} className={`min-w-0 flex-1 text-center text-[10px] leading-tight ${day.isToday ? 'font-semibold text-white' : 'text-white/40'}`}>
            {(day.isToday ? 'hoje' : day.label).split(' ').map((part) => <span key={part} className="block overflow-hidden">{part}</span>)}
          </li>)}
        </ol>
      </figure>}
  </div>;
}
