import { Skeleton, Spinner } from '@/components/ui';

export default function Loading() {
  return (
    <section aria-busy="true" aria-label="Carregando funil" className="mx-auto max-w-[1840px] space-y-5 p-page pt-6 md:pt-10">
      <Spinner label="Carregando funil…" />
      <Skeleton className="h-9 w-40" />
      <Skeleton className="h-11 w-full max-w-md" />
      <div className="flex gap-2 overflow-hidden xl:grid xl:grid-cols-6">
        {[0, 1, 2, 3, 4, 5].map((column) => <div key={column} className="w-64 shrink-0 space-y-2 xl:w-auto">
          <Skeleton className="h-6 w-28" />
          <Skeleton className="h-32 w-full rounded-card" />
          <Skeleton className="h-32 w-full rounded-card" />
        </div>)}
      </div>
    </section>
  );
}
