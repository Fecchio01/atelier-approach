import type { DayCount } from '@/lib/dashboard-charts';

/** Columns for what is late, due today and coming in the next days. */
export function FollowUpChart({ overdue, today, upcoming }: { overdue: number; today: number; upcoming: DayCount[] }) {
  const columns = [
    { key: 'overdue', label: 'Atras.', count: overdue, color: '#fb7185' },
    { key: 'today', label: 'Hoje', count: today, color: '#a7d81a' },
    ...upcoming.map((day) => ({ key: day.key, label: day.label, count: day.count, color: '#3987e5' }))
  ];
  const maximum = Math.max(1, ...columns.map((column) => column.count));
  return <figure className="mt-4" aria-label="Follow-ups por dia">
    <ol className="flex h-56 items-stretch gap-1.5 border-b border-white/15">
      {columns.map((column) => <li key={column.key} title={`${column.label}: ${column.count} follow-up${column.count === 1 ? '' : 's'}`}
        className={`flex min-w-0 flex-1 flex-col items-center justify-end rounded-t-md hover:bg-white/[0.04] ${column.key === 'today' ? 'mr-1.5' : ''}`}>
        <span className={`mb-1 text-xs font-semibold tabular-nums ${column.count ? 'text-white' : 'text-white/25'}`}>{column.count}</span>
        {column.count > 0 && <span aria-hidden="true" className="block w-full max-w-9 rounded-t-[4px]" style={{ height: `${Math.max(3, column.count / maximum * 82)}%`, background: column.color }} />}
      </li>)}
    </ol>
    <ol className="mt-1.5 flex gap-1.5" aria-hidden="true">
      {columns.map((column) => <li key={column.key} className={`min-w-0 flex-1 text-center text-[10px] leading-tight text-white/45 ${column.key === 'today' ? 'mr-1.5' : ''}`}>{column.label.split(' ').map((part) => <span key={part} className="block truncate">{part}</span>)}</li>)}
    </ol>
  </figure>;
}
