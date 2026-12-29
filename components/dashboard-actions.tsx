'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { CheckCircleIcon } from '@phosphor-icons/react';

import { dashboardMenu, type DashboardMenuEntry } from '@/lib/dashboard-menu';
import { Button } from './ui';
import { Menu } from './ui/menu';
import { Sheet } from './ui/sheet';
import { useToast } from './ui/toast';
import { useDailyClose } from './use-daily-close';

/** The ••• menu of the Painel and the state of the day's close. */
export function DashboardActions({ initiallyClosed, reportHref, manages = false }: { initiallyClosed: boolean; reportHref: string; manages?: boolean }) {
  const router = useRouter();
  const notify = useToast();
  const { closed, submitting, error, clearError, closeDay, reopenDay } = useDailyClose(initiallyClosed);
  const [confirming, setConfirming] = useState(false);

  const run: Record<DashboardMenuEntry['id'], () => void> = {
    close: () => void closeDay().then((done) => { if (done) notify({ message: 'Dia fechado. O retrato de hoje foi salvo.' }); }),
    report: () => router.push(reportHref),
    // The importer lives in Relatórios; the menu only takes you there.
    import: () => router.push('/relatorios#result-import-heading'),
    reopen: () => { clearError(); setConfirming(true); }
  };

  return <>
    <Menu label="Mais ações do painel" items={dashboardMenu({ closed, manages }).map(({ id, label }) => ({ label, onSelect: run[id], danger: id === 'reopen' }))} />
    <div role="status" aria-label="Fechamento do dia" className="order-last w-full text-caption text-ink-3 empty:sr-only">
      {submitting && !confirming ? 'Fechando o dia…' : closed ? <span className="inline-flex flex-wrap items-center gap-x-2">
        <CheckCircleIcon size={16} weight="fill" className="text-success" aria-hidden="true" />Dia fechado
        <Link href={reportHref} className="inline-flex min-h-tap items-center font-semibold text-brand-ink md:min-h-9">Abrir relatório de hoje</Link>
      </span> : null}
    </div>
    {error && !confirming ? <p role="alert" className="order-last w-full text-caption text-danger">{error}</p> : null}
    <Sheet open={confirming} onClose={() => setConfirming(false)} title="Reabrir o dia?" description="O relatório e o PDF de hoje serão removidos. As atividades do CRM continuam salvas.">
      {error ? <p role="alert" className="mt-3 text-body text-danger">{error}</p> : null}
      <div className="mt-5 grid gap-2 sm:grid-cols-2">
        <Button disabled={submitting} onClick={() => setConfirming(false)}>Manter fechado</Button>
        <Button variant="danger" disabled={submitting} onClick={() => void reopenDay().then((done) => { if (done) setConfirming(false); })}>{submitting ? 'Reabrindo…' : 'Confirmar reabertura'}</Button>
      </div>
    </Sheet>
  </>;
}
