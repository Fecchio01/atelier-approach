'use client';

import { useEffect } from 'react';
import { useReportPeriodNavigationState } from '@/components/report-period-navigation-state';
import AppError from '../error';

/** The same failure screen as everywhere else; reports only have to release their period buttons. */
export default function ReportsError(props: { error: Error & { digest?: string }; reset: () => void }) {
  const { clearPendingNavigation } = useReportPeriodNavigationState();

  useEffect(() => {
    clearPendingNavigation();
  }, [clearPendingNavigation]);

  return <AppError {...props} />;
}
