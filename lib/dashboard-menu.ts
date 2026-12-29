export type DashboardMenuEntry = { id: 'close' | 'report' | 'import' | 'reopen'; label: string };

/** What the Painel menu offers: each person sees only what they could already use. */
export function dashboardMenu({ closed, manages }: { closed: boolean; manages: boolean }): DashboardMenuEntry[] {
  return [
    closed ? { id: 'report', label: 'Abrir relatório de hoje' } : { id: 'close', label: 'Fechar o dia' },
    ...(manages ? [{ id: 'import', label: 'Importar resultados (PDF)' } as const] : []),
    ...(manages && closed ? [{ id: 'reopen', label: 'Reabrir dia' } as const] : [])
  ];
}
