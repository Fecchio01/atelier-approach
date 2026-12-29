import { Skeleton, Spinner } from '@/components/ui';

export default function Loading() {
  return (
    <section aria-busy="true" aria-label="Carregando seção" className="mx-auto max-w-2xl space-y-section p-page pt-6 md:pt-12">
      <Spinner label="Carregando seção…" />
      <div className="space-y-3">
        <Skeleton className="h-3 w-36" />
        <Skeleton className="h-9 w-56 max-w-full" />
        <Skeleton className="h-4 w-80 max-w-full" />
      </div>
      {[0, 1].map((group) => <div key={group} className="space-y-4 rounded-card bg-surface-1 p-4">
        {[0, 1, 2].map((row) => <Skeleton key={row} className="h-9 w-full" />)}
      </div>)}
    </section>
  );
}
