// How a menu or the search asks for a spreadsheet without leaving the screen it is on.
export type ExportKind = 'companies' | 'sales' | 'report';
export type ExportRequested = { kind: ExportKind; filters: Record<string, unknown> };

export const exportEvent = 'atelier:export';

const providers = new Map<ExportKind, () => Record<string, unknown>>();

/** The screen on view says how it is filtered; the returned function forgets it on leaving. */
export function provideExportFilters(kind: ExportKind, filters: () => Record<string, unknown>) {
  providers.set(kind, filters);
  return () => { if (providers.get(kind) === filters) providers.delete(kind); };
}

export function requestExport(kind: ExportKind) {
  window.dispatchEvent(new CustomEvent<ExportRequested>(exportEvent, { detail: { kind, filters: providers.get(kind)?.() ?? {} } }));
}
