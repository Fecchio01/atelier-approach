import type { Metadata } from 'next';
import { MagnifyingGlassIcon } from '@phosphor-icons/react/dist/ssr';

import { StatusScreen } from '@/components/status-screen';
import { buttonClass } from '@/components/ui';

export const metadata: Metadata = { title: 'Página não encontrada · Arvello Approach' };

export default function NotFound() {
  return <StatusScreen icon={<MagnifyingGlassIcon size={32} aria-hidden="true" className="text-ink-4" />} title="Página não encontrada" description="Este endereço não existe ou mudou de lugar.">
    {/* A full load: whatever led here starts over. */}
    {/* eslint-disable-next-line @next/next/no-html-link-for-pages */}
    <a href="/" className={buttonClass('primary')}>Ir para o início</a>
  </StatusScreen>;
}
