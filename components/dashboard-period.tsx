'use client';

import { createContext, Fragment, useContext, useState, type ReactNode } from 'react';

export type Period = 'day' | 'week' | 'month';

const PeriodContext = createContext<{ period: Period; select: (period: Period) => void } | null>(null);

/** Holds the chosen period in the browser: every view is already rendered, so switching asks the server for nothing. */
export function DashboardPeriodProvider({ initial, children }: { initial: Period; children: ReactNode }) {
  const [period, setPeriod] = useState(initial);
  const select = (next: Period) => {
    setPeriod(next);
    // Keeps reload and shared links on the same period.
    window.history.replaceState(null, '', `/painel?period=${next}`);
  };
  return <PeriodContext.Provider value={{ period, select }}>{children}</PeriodContext.Provider>;
}

export function useDashboardPeriod() {
  const context = useContext(PeriodContext);
  if (!context) throw new Error('Missing dashboard period provider.');
  return context;
}

export function DashboardPeriodView(views: Record<Period, ReactNode>) {
  const { period } = useDashboardPeriod();
  return <Fragment key={period}>{views[period]}</Fragment>;
}
