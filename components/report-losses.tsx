import { formatPercent } from '@/lib/dashboard-charts';
import { plural } from '@/lib/labels';
import type { Losses } from '@/lib/losses';

import { BarList, Panel } from './report-parts';

const day = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', day: '2-digit', month: '2-digit' });

export function ReportLosses({ losses }: { losses: Losses }) {
  const largest = Math.max(...losses.reasons.map((item) => item.count), 1);
  return <Panel id="losses-title" title="Motivos de perda" description={losses.total
    ? `${plural(losses.total, 'empresa descartada', 'empresas descartadas')} no período e não recuperada${losses.total === 1 ? '' : 's'}.`
    : undefined}>
    {losses.total === 0 ? <p className="mt-3 text-body text-ink-3">Nenhuma perda neste período.</p> : <div className="mt-4">
      <BarList label="Perdas por motivo" rows={losses.reasons.map((item) => ({
        key: item.reason,
        name: item.label,
        value: `${item.count} · ${formatPercent(item.percent)}`,
        ratio: item.count / largest,
        muted: item.reason === 'NONE',
        detail: item.reason === 'NONE' ? 'Descartes automáticos ou sem motivo registrado.' : undefined
      }))} />
      {losses.otherNotes.length > 0 && <details className="mt-3">
        <summary className="flex min-h-tap cursor-pointer items-center text-body font-semibold text-brand-ink">Ver anotações de “Outro”</summary>
        <ul className="divide-y divide-line">
          {losses.otherNotes.slice(0, 50).map((note, index) => <li key={index} className="py-2">
            <p className="text-body text-ink [overflow-wrap:anywhere]">{note.note}</p>
            <p className="text-caption text-ink-3 [overflow-wrap:anywhere]">{note.company} · {day.format(note.createdAt)}</p>
          </li>)}
        </ul>
        {losses.otherNotes.length > 50 && <p className="text-caption text-ink-3">Mostrando as 50 mais recentes.</p>}
      </details>}
    </div>}
  </Panel>;
}
