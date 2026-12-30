'use client';

import { useState } from 'react';
import Link from 'next/link';
import { ArrowRightIcon, CheckCircleIcon } from '@phosphor-icons/react';

import { useDailyClose } from './use-daily-close';
import { Button, buttonClass, Card } from './ui';
import { Sheet } from './ui/sheet';

export function DailyCloseControl({ initiallyClosed, reportHref, canReopen = false }: { initiallyClosed: boolean; reportHref: string; canReopen?: boolean }) {
  const { closed, submitting, error, clearError, closeDay, reopenDay: reopen } = useDailyClose(initiallyClosed);
  const [confirmingReopen, setConfirmingReopen] = useState(false);

  async function reopenDay() {
    if (await reopen()) setConfirmingReopen(false);
  }

  return <section aria-label="Fechamento diário">
    <Card className="flex min-w-0 flex-col gap-3 p-4 sm:flex-row sm:items-center sm:justify-between sm:gap-5 md:px-5">
      <div className="min-w-0">
        <p className="text-body font-semibold text-ink">Fechamento da equipe</p>
        <p className="text-caption text-ink-3">Salva um retrato das atividades registradas hoje.</p>
        {error && !confirmingReopen ? <p role="alert" className="mt-1 text-caption text-danger">{error}</p> : null}
      </div>
      {closed ? <div role="status" className="flex shrink-0 flex-wrap items-center gap-2">
        <span className="mr-1 inline-flex items-center gap-2 text-body font-semibold text-ink"><CheckCircleIcon size={18} weight="fill" aria-hidden="true" className="text-success" />Dia fechado</span>
        <Link href={reportHref} className={buttonClass('quiet')}>Abrir relatório de hoje<ArrowRightIcon size={15} aria-hidden="true" /></Link>
        {canReopen && <Button onClick={() => { clearError(); setConfirmingReopen(true); }}>Reabrir dia</Button>}
      </div> : <Button variant="primary" onClick={() => void closeDay()} disabled={submitting} className="shrink-0">
        {submitting ? 'Fechando...' : 'Fechar o dia'}
      </Button>}
    </Card>

    {canReopen && <Sheet open={confirmingReopen} onClose={() => setConfirmingReopen(false)} title="Reabrir o dia?" description="O relatório e o PDF de hoje serão removidos. As atividades do funil continuarão salvas.">
      {error ? <p role="alert" className="mt-3 text-body text-danger">{error}</p> : null}
      <div className="mt-5 flex flex-col gap-2 md:flex-row-reverse">
        <Button variant="danger" onClick={() => void reopenDay()} disabled={submitting}>{submitting ? 'Reabrindo...' : 'Confirmar reabertura'}</Button>
        <Button onClick={() => setConfirmingReopen(false)} disabled={submitting}>Manter fechado</Button>
      </div>
    </Sheet>}
  </section>;
}
