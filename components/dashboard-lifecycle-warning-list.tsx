'use client';

import { useState } from 'react';
import Link from 'next/link';

import type { DashboardLifecycleWarning } from '@/lib/dashboard-lifecycle-warnings';

function shortDate(value: Date) {
  return new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'short', timeStyle: 'short' }).format(value);
}

function WarningItem({ warning }: { warning: DashboardLifecycleWarning }) {
  return <li>
    <Link href={`/crm?lead=${encodeURIComponent(warning.leadId)}`} className="group flex min-h-16 flex-wrap items-center justify-between gap-x-4 gap-y-1 py-3">
      <span className="min-w-0">
        <strong className="block text-body font-semibold text-ink [overflow-wrap:anywhere] group-hover:text-brand-ink">{warning.leadName}</strong>
        <span className="mt-0.5 block text-caption text-ink-3 [overflow-wrap:anywhere]">{warning.currentStage} · origem: {warning.originStage ?? 'não registrada'}</span>
        <span className="block text-caption text-ink-3">Prazo: {shortDate(warning.discardAt)}</span>
      </span>
      <span className="text-caption font-semibold text-warning">{warning.remainingTime}</span>
    </Link>
  </li>;
}

export function DashboardLifecycleWarningList({ warnings }: { warnings: DashboardLifecycleWarning[] }) {
  const [isExpanded, setIsExpanded] = useState(false);
  const [firstWarning, ...remainingWarnings] = warnings;
  if (!firstWarning) return null;

  return <>
    <ul id="lifecycle-warning-additional-leads" className="mt-2 divide-y divide-line">
      <WarningItem warning={firstWarning} />
      {isExpanded && remainingWarnings.map((warning) => <WarningItem key={warning.leadId} warning={warning} />)}
    </ul>
    {remainingWarnings.length > 0 && <button
      type="button"
      aria-expanded={isExpanded}
      aria-controls="lifecycle-warning-additional-leads"
      onClick={() => setIsExpanded((expanded) => !expanded)}
      className="inline-flex min-h-tap items-center gap-1 text-body font-semibold text-brand-ink desk:min-h-9"
    >
      {isExpanded ? 'Ver menos' : 'Ver mais'}
    </button>}
  </>;
}
