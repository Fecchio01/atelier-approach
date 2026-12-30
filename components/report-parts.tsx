import type { ReactNode } from 'react';
import { CaretDownIcon } from '@phosphor-icons/react/dist/ssr';

import { Card } from './ui';

/* Pieces shared by Relatórios and Financeiro. */

/** A titled card. `id` names its heading, so the section has an accessible name. */
export function Panel({ id, title, description, action, children, className = '' }: { id: string; title: string; description?: ReactNode; action?: ReactNode; children: ReactNode; className?: string }) {
  return <section aria-labelledby={id} className={`min-w-0 ${className}`}>
    <Card className="h-full min-w-0 p-4 md:p-5">
      <div className="flex flex-wrap items-start justify-between gap-x-3">
        <div className="min-w-0">
          <h2 id={id} className="text-headline font-semibold text-ink">{title}</h2>
          {description ? <p className="mt-0.5 text-caption text-ink-3">{description}</p> : null}
        </div>
        {action}
      </div>
      {children}
    </Card>
  </section>;
}

/** A number with its name, inside a `<dl>`. Long amounts wrap instead of being cut. */
export function Stat({ label, value, detail, large = false, className = '' }: { label: string; value: ReactNode; detail?: ReactNode; large?: boolean; className?: string }) {
  return <div className={`min-w-0 ${className}`}>
    <dt className="text-caption font-semibold text-ink-3">{label}</dt>
    <dd>
      <span className={`block font-semibold tabular-nums text-ink [overflow-wrap:anywhere] ${large ? 'text-title @2xl:text-largetitle' : 'text-title'}`}>{value}</span>
      {detail ? <span className="block text-caption text-ink-3 [overflow-wrap:anywhere]">{detail}</span> : null}
    </dd>
  </div>;
}

/** What is used now and then: one line until asked for. Works without JavaScript. */
export function Disclosure({ title, hint, children, className = '' }: { title: string; hint?: ReactNode; children: ReactNode; className?: string }) {
  return <details className={`group min-w-0 rounded-card bg-surface-1 shadow-raised ${className}`}>
    <summary className="flex min-h-tap cursor-pointer list-none items-center gap-3 rounded-card px-4 py-2.5 [&::-webkit-details-marker]:hidden md:px-5">
      <span className="min-w-0 flex-1">
        <span className="block text-body font-semibold text-ink">{title}</span>
        {hint ? <span className="block text-caption text-ink-3">{hint}</span> : null}
      </span>
      <CaretDownIcon size={16} weight="bold" aria-hidden="true" className="shrink-0 text-ink-3 transition-transform group-open:rotate-180 motion-reduce:transition-none" />
    </summary>
    <div className="min-w-0 border-t border-line px-4 py-3 md:px-5">{children}</div>
  </details>;
}

/**
 * One bar per row, with every value written beside it: the list itself is the text of the chart,
 * and the bar only helps compare. `muted` is for what is not of the same kind as the rest.
 */
export function BarList({ label, rows }: { label: string; rows: { key: string; name: ReactNode; value: ReactNode; detail?: ReactNode; ratio: number; muted?: boolean }[] }) {
  return <ul aria-label={label} className="grid gap-3">
    {rows.map((row) => <li key={row.key} className={`min-w-0 ${row.muted ? 'border-t border-line pt-3' : ''}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-x-3">
        <span className="min-w-0 text-body text-ink-2 [overflow-wrap:anywhere]">{row.name}</span>
        <span className="min-w-0 text-body font-semibold tabular-nums text-ink [overflow-wrap:anywhere]">{row.value}</span>
      </div>
      <div aria-hidden="true" className="mt-1.5 h-2 border-l border-line">
        <div className={`h-full rounded-r-[4px] ${row.muted ? 'bg-ink-4' : 'bg-brand-ink'}`} style={{ width: `${row.ratio > 0 ? Math.max(1.5, Math.min(1, row.ratio) * 100) : 0}%` }} />
      </div>
      {row.detail ? <p className="mt-1 text-caption text-ink-3 [overflow-wrap:anywhere]">{row.detail}</p> : null}
    </li>)}
  </ul>;
}

/** A table that also fits a phone: each row is a name with its labelled numbers. */
export function RowList({ rows, empty }: { rows: { key: string; name: string; values: [label: string, value: ReactNode][] }[]; empty: string }) {
  if (!rows.length) return <p className="text-body text-ink-3">{empty}</p>;
  return <ul className="@container divide-y divide-line">
    {rows.map((row) => <li key={row.key} className="grid gap-1.5 py-3 first:pt-0 last:pb-0 @xl:grid-cols-[minmax(0,12rem)_minmax(0,1fr)] @xl:items-center @xl:gap-4">
      <p className="min-w-0 text-body font-semibold text-ink [overflow-wrap:anywhere]">{row.name}</p>
      <dl className="grid grid-cols-3 gap-x-3 gap-y-1.5 @xl:grid-flow-col @xl:auto-cols-fr @xl:grid-cols-none">
        {row.values.map(([label, value]) => <div key={label} className="min-w-0">
          <dt className="text-caption text-ink-3">{label}</dt>
          <dd className="text-body tabular-nums text-ink [overflow-wrap:anywhere]">{value}</dd>
        </div>)}
      </dl>
    </li>)}
  </ul>;
}
