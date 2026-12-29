import type { DayCount } from '@/lib/dashboard-charts';

const done = 'var(--ui-brand-ink)';
const scheduled = 'var(--ui-info)';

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
  // One or two returns are already told by the numbers above.
  const drawn = completedTotal + upcomingTotal + today >= 3;

  return <div className="@container mt-4 flex flex-col">
    <dl className="grid grid-cols-2 gap-x-4 gap-y-3 @lg:grid-cols-4">
      {[
        { label: 'Em atraso', value: overdue, color: 'var(--ui-danger)' },
        { label: 'Para hoje', value: today, color: 'var(--ui-ink-3)' },
        { label: 'Próximos 7 dias', value: upcomingTotal, color: scheduled },
        { label: 'Feitos em 7 dias', value: completedTotal, color: done }
      ].map((item) => <div key={item.label} className="min-w-0">
        <dt className="flex items-center gap-1.5 text-caption text-ink-3"><span aria-hidden="true" className="size-2 shrink-0 rounded-full" style={{ background: item.color }} />{item.label}</dt>
        <dd className={`text-title font-semibold tabular-nums ${item.value ? 'text-ink' : 'text-ink-4'}`}>{item.value}</dd>
      </div>)}
    </dl>

    {drawn ? <figure className="mt-4 flex flex-col" aria-label="Follow-ups feitos e agendados por dia">
      <p className="flex gap-4 text-caption text-ink-3">
        <span className="flex items-center gap-1.5"><span aria-hidden="true" className="size-2 rounded-sm" style={{ background: done }} />Feitos</span>
        <span className="flex items-center gap-1.5"><span aria-hidden="true" className="size-2 rounded-sm" style={{ background: scheduled }} />Agendados</span>
      </p>
      <ol className="mt-2 flex h-32 items-stretch gap-0.5 border-b border-line">
        {days.map((day) => {
          const total = day.done + day.scheduled;
          const description = `${day.label}: ${day.done} feito${day.done === 1 ? '' : 's'}, ${day.scheduled} agendado${day.scheduled === 1 ? '' : 's'}`;
          return <li key={day.key} title={description} aria-label={description}
            className={`flex min-w-0 flex-1 flex-col rounded-t-md pt-5 ${day.isToday ? 'bg-surface-2' : ''}`}>
            <span aria-hidden="true" className="relative min-h-0 flex-1">
              <span className="absolute inset-x-0 bottom-0 mx-auto flex max-w-6 flex-col justify-end gap-0.5" style={{ height: `${total / maximum * 100}%` }}>
                {total > 0 && <span className="absolute inset-x-0 -top-5 text-center text-caption font-semibold tabular-nums text-ink">{total}</span>}
                {day.scheduled > 0 && <span className="block rounded-t-[4px]" style={{ flexGrow: day.scheduled, flexBasis: 0, minHeight: 3, background: scheduled }} />}
                {day.done > 0 && <span className={`block ${day.scheduled ? '' : 'rounded-t-[4px]'}`} style={{ flexGrow: day.done, flexBasis: 0, minHeight: 3, background: done }} />}
              </span>
            </span>
          </li>;
        })}
      </ol>
      {/* Every other day is named on a narrow card: fourteen names do not fit at a readable size. */}
      <ol aria-hidden="true" className="mt-1.5 flex gap-0.5">
        {days.map((day, index) => <li key={day.key} className={`flex min-w-0 flex-1 justify-center text-caption leading-tight ${day.isToday ? 'font-semibold text-ink' : 'text-ink-3'}`}>
          <span className={(index - (completed.length - 1)) % 2 === 0 ? 'whitespace-nowrap' : 'hidden @2xl:inline'}>{day.isToday ? 'hoje' : day.label.split(' ')[1]}</span>
        </li>)}
      </ol>
    </figure> : completedTotal + upcomingTotal + today === 0 && overdue === 0 ? <p className="mt-3 text-caption text-ink-3">Nenhum follow-up feito nos últimos 7 dias nem marcado para os próximos.</p> : null}
  </div>;
}
