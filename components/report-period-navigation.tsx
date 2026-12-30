'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { useReportPeriodNavigationState, type ReportPeriod } from './report-period-navigation-state';

const periodLabels: Record<ReportPeriod, string> = {
  day: 'diário',
  week: 'semanal',
  month: 'ciclo atual'
};

export function ReportPeriodNavigation({ activePeriod, date }: { activePeriod: ReportPeriod | null; date: string }) {
  const { pendingPeriod, beginNavigation, clearPendingNavigation } = useReportPeriodNavigationState();
  const links: { period: ReportPeriod; label: string; href: string }[] = [
    { period: 'day', label: 'Diário', href: `/relatorios?period=day&date=${date}` },
    { period: 'week', label: 'Esta semana', href: '/relatorios?period=week' },
    { period: 'month', label: 'Ciclo atual', href: '/relatorios?period=month' }
  ];

  useEffect(() => {
    if (activePeriod && pendingPeriod === activePeriod) clearPendingNavigation(activePeriod);
  }, [activePeriod, pendingPeriod, clearPendingNavigation]);

  return <nav aria-label="Período do relatório" aria-busy={Boolean(pendingPeriod)} className="flex w-full flex-wrap gap-1 rounded-card bg-surface-2 p-1 sm:w-fit">
    {links.map((link) => {
      const active = activePeriod === link.period;
      const locked = pendingPeriod !== null;
      return <Link key={link.period} href={link.href} aria-current={active ? 'page' : undefined} aria-disabled={locked ? true : undefined} tabIndex={locked ? -1 : undefined} onNavigate={(event) => {
        if (active || !beginNavigation(link.period)) event.preventDefault();
      }} className={`inline-flex min-h-tap flex-1 items-center justify-center whitespace-nowrap rounded-control px-3 text-center text-body font-semibold sm:flex-none sm:px-4 desk:min-h-9 ${locked ? 'pointer-events-none opacity-60' : ''} ${active ? 'bg-surface-3 text-ink shadow-raised' : 'text-ink-3 hover:text-ink'}`}>
        {link.label}
      </Link>;
    })}
    {pendingPeriod ? <p role="status" className="basis-full px-2 py-1 text-caption text-ink-3">Abrindo relatório {periodLabels[pendingPeriod]}…</p> : null}
  </nav>;
}
