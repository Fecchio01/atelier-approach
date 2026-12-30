import { Card, Skeleton } from '@/components/ui';

export default function FinanceLoading() {
  return <section aria-busy="true" aria-label="Carregando Financeiro" className="mx-auto max-w-5xl space-y-4 p-page pt-6 md:pt-10">
    <header className="pb-2">
      <p className="text-caption font-semibold text-[color:var(--ui-eyebrow)]">Visão financeira</p>
      <h1 className="mt-1 text-largetitle font-bold text-ink">Faturamento registrado</h1>
      <p role="status" className="sr-only">Carregando os valores.</p>
    </header>
    <Card className="p-4 md:p-5">
      <div className="grid grid-cols-2 gap-4">
        {Array.from({ length: 4 }, (_, index) => <div key={index}><Skeleton className="h-4 w-28 max-w-full" /><Skeleton className="mt-2 h-8 w-32 max-w-full" /></div>)}
      </div>
    </Card>
    <div className="grid gap-4 lg:grid-cols-2">
      {Array.from({ length: 2 }, (_, index) => <Card key={index} className="p-4 md:p-5"><Skeleton className="h-5 w-44 max-w-full" /><Skeleton className="mt-4 h-40 w-full" /></Card>)}
    </div>
  </section>;
}
