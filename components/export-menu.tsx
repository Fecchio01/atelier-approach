'use client';

import { requestExport, type ExportKind } from '@/lib/export-request';
import { Menu } from './ui/menu';

/** The ••• of a screen whose only extra action is its spreadsheet. */
export function ExportMenu({ kind, label }: { kind: ExportKind; label: string }) {
  return <Menu label={label} items={[{ label: 'Exportar para planilha', onSelect: () => requestExport(kind) }]} />;
}
