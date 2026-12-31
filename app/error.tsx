'use client';

import { ArrowCounterClockwiseIcon, WarningCircleIcon } from '@phosphor-icons/react';

import { StatusScreen } from '@/components/status-screen';
import { Button, buttonClass } from '@/components/ui';

export default function RootError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return <StatusScreen icon={<WarningCircleIcon size={32} aria-hidden="true" className="text-warning" />} title="Algo deu errado" description="Não foi possível carregar esta página. Tente novamente em instantes.">
    <Button variant="primary" onClick={reset}><ArrowCounterClockwiseIcon size={17} aria-hidden="true" /> Tentar novamente</Button>
    {/* A full load clears whatever broke. */}
    {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
    <a href="/" className={buttonClass('quiet')}>Ir para o início</a>
  </StatusScreen>;
}
