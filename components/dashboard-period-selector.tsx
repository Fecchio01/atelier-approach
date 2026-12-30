'use client';

import Link from 'next/link';
import { motion } from 'motion/react';
import { useDashboardPeriod, type Period } from './dashboard-period';
import { springs } from './motion-primitives';

const periods: readonly [Period, string][] = [['day', 'Hoje'], ['week', 'Semana'], ['month', 'Ciclo mensal']];

export function DashboardPeriodSelector() {
  const { period, select } = useDashboardPeriod();
  return <nav aria-label="Período do dashboard" className="grid w-full auto-cols-fr grid-flow-col rounded-control bg-surface-2 p-0.5 sm:w-auto">
    {periods.map(([value, label]) => {
      const selected = period === value;
      return <Link
        key={value}
        href={`/painel?period=${value}`}
        onClick={(event) => {
          if (event.metaKey || event.ctrlKey || event.shiftKey) return;
          event.preventDefault();
          select(value);
        }}
        aria-current={selected ? 'page' : undefined}
        className={`relative isolate flex min-h-tap items-center justify-center whitespace-nowrap rounded-[calc(var(--radius-control)-2px)] px-3 text-body desk:min-h-8 ${selected ? 'font-semibold text-ink' : 'text-ink-3 hover:text-ink'}`}
      >
        {selected ? <motion.span layoutId="dashboard-period-selection" aria-hidden="true" transition={springs.ui} className="absolute inset-0 -z-10 rounded-[inherit] bg-surface-3 shadow-raised" /> : null}
        <span className="relative">{label}</span>
      </Link>;
    })}
  </nav>;
}
