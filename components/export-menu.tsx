'use client';

import { requestExport, type ExportKind } from '@/lib/export-request';
import { Menu } from './ui/menu';

/** The ••• of a screen whose only extra action is its spreadsheet. */
export function ExportMenu({ kind, label }: { kind: ExportKind; label: string }) {
  // Stacked under the title on a phone, it stays at the right like every other •••.
  return <div className="flex justify-end">
    <Menu label={label} items={[{ label: 'Exportar para planilha', onSelect: () => requestExport(kind) }]} />
  </div>;
}
