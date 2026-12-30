'use client';

import { useRouter } from 'next/navigation';

import { Menu } from './ui/menu';

/** What Relatórios offers now and then. */
export function ReportActions({ manages }: { manages: boolean }) {
  const router = useRouter();
  return <Menu label="Mais ações dos relatórios" items={[
    ...(manages ? [{
      label: 'Importar resultados (PDF)',
      onSelect: () => document.getElementById('importar')?.scrollIntoView({ block: 'start' })
    }] : []),
    { label: 'Editar metas', onSelect: () => router.push('/metas') },
    { label: 'Ir para o Painel', onSelect: () => router.push('/painel') }
  ]} />;
}
