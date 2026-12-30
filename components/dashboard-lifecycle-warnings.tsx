import { DashboardLifecycleWarningList } from '@/components/dashboard-lifecycle-warning-list';

import type { DashboardLifecycleWarning } from '@/lib/dashboard-lifecycle-warnings';

export function DashboardLifecycleWarnings({ warnings }: { warnings: DashboardLifecycleWarning[] }) {
  if (warnings.length === 0) return null;

  return <section aria-labelledby="lifecycle-warning-title" className="rounded-card bg-surface-1 p-4 shadow-raised md:p-5">
    <div className="flex items-start gap-3">
      <span aria-hidden="true" className="flex size-9 shrink-0 items-center justify-center rounded-full bg-warning/15 text-headline font-semibold text-warning">!</span>
      <div className="min-w-0">
        <h2 id="lifecycle-warning-title" className="text-headline font-semibold text-ink">Atenção aos próximos descartes</h2>
        <p className="mt-0.5 text-caption text-ink-3">Este aviso é informativo. Empresas sem avanço são movidas automaticamente para a lixeira ao fim do prazo.</p>
      </div>
    </div>
    <DashboardLifecycleWarningList warnings={warnings} />
  </section>;
}
