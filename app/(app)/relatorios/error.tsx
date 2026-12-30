'use client';

import { useEffect } from 'react';
import { useReportPeriodNavigationState } from '@/components/report-period-navigation-state';
import { Button, Card } from '@/components/ui';

export default function ReportsError({ reset }: { reset: () => void }) {
  const { clearPendingNavigation } = useReportPeriodNavigationState();

  useEffect(() => {
    clearPendingNavigation();
  }, [clearPendingNavigation]);

  return <section role="alert" className="mx-auto max-w-3xl p-page pt-10">
    <Card className="p-5">
      <h1 className="text-title font-semibold text-ink">Não foi possível carregar este relatório.</h1>
      <p className="mt-2 text-body text-ink-3">A navegação foi liberada. Tente novamente em instantes.</p>
      <Button variant="primary" className="mt-4" onClick={reset}>Tentar novamente</Button>
    </Card>
  </section>;
}
