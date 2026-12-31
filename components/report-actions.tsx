'use client';

import { useEffect } from 'react';
import { useRouter } from 'next/navigation';

import { provideExportFilters, requestExport } from '@/lib/export-request';
import { Menu } from './ui/menu';

/** What Relatórios offers now and then. `period` and `start` say which cycle is on screen. */
export function ReportActions({ manages, period, start }: { manages: boolean; period: 'week' | 'month'; start?: string }) {
  const router = useRouter();
  useEffect(() => provideExportFilters('report', () => ({ period, start })), [period, start]);
  return <Menu label="Mais ações dos relatórios" items={[
    { label: 'Exportar para planilha', onSelect: () => requestExport('report') },
    ...(manages ? [{
      label: 'Importar resultados (PDF)',
      onSelect: () => document.getElementById('importar')?.scrollIntoView({ block: 'start' })
    }] : []),
    { label: 'Editar metas', onSelect: () => router.push('/metas') },
    { label: 'Ir para o Painel', onSelect: () => router.push('/painel') }
  ]} />;
}
