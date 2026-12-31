'use client';

import { useEffect } from 'react';
import { ArrowCounterClockwiseIcon, WarningCircleIcon } from '@phosphor-icons/react';

import { Button, buttonClass } from '@/components/ui';

export default function AppError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => {
    window.dispatchEvent(new Event('atelier:navigation-error'));
  }, []);

  return <section role="alert" className="mx-auto flex min-h-[55vh] max-w-xl flex-col items-center justify-center px-6 py-12 text-center">
    <WarningCircleIcon size={32} aria-hidden="true" className="text-warning" />
    <h1 className="mt-4 text-title font-semibold text-ink">Não foi possível carregar esta página</h1>
    <p className="mt-2 max-w-md text-body text-ink-3">Tente novamente. Se o problema persistir, volte ao início e abra a seção outra vez.</p>
    <div className="mt-6 flex flex-wrap justify-center gap-2">
      <Button variant="primary" onClick={reset}><ArrowCounterClockwiseIcon size={17} aria-hidden="true" /> Tentar novamente</Button>
      {/* A full load clears whatever broke. */}
      {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
      <a href="/" className={buttonClass('quiet')}>Ir para o início</a>
    </div>
  </section>;
}
