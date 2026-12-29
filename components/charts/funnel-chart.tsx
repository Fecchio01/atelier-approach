import { plural } from '@/lib/labels';
import Link from 'next/link';

export type FunnelItem = { label: string; leads: number };

function Bars({ items, maximum, total, color }: { items: FunnelItem[]; maximum: number; total: number; color: string }) {
  return <ul className="grid gap-1">
    {items.map((item) => <li key={item.label} title={`${item.label}: ${item.leads} de ${plural(total, 'empresa', 'empresas')}`}
      className="grid grid-cols-[minmax(0,8.5rem)_minmax(0,1fr)_3.5rem] items-center gap-3 py-0.5">
      <span className="text-caption text-ink-2 [overflow-wrap:anywhere]">{item.label}</span>
      {/* Centred bars give the funnel its shape while keeping lengths comparable. */}
      <span className="flex h-5 justify-center" aria-hidden="true">
        <span className="block h-full rounded-[4px]" style={{ width: item.leads ? `${Math.max(1.5, item.leads / maximum * 100)}%` : '2px', background: item.leads ? color : 'var(--ui-line)' }} />
      </span>
      <span className="text-right tabular-nums"><strong className="block text-body font-semibold text-ink">{item.leads}</strong>
        <span className="block text-caption text-ink-3">{total ? Math.round(item.leads / total * 100) : 0}%</span></span>
    </li>)}
  </ul>;
}

export function FunnelChart({ main, auxiliary }: { main: FunnelItem[]; auxiliary: FunnelItem[] }) {
  const all = [...main, ...auxiliary];
  const total = all.reduce((sum, item) => sum + item.leads, 0);
  const maximum = Math.max(1, ...all.map((item) => item.leads));
  return <div className="mt-3 flex flex-1 flex-col gap-3">
    {total === 0 ? <p className="text-body text-ink-3">Nenhuma empresa no funil ainda.</p> : <>
      <p className="flex items-baseline gap-2"><strong className="text-title font-semibold text-ink">{total}</strong><span className="text-caption text-ink-3">{total === 1 ? 'empresa' : 'empresas'} no CRM</span></p>
      <Bars items={main} maximum={maximum} total={total} color="var(--ui-brand-ink)" />
      {auxiliary.length > 0 && <div className="border-t border-line pt-3">
        <p className="mb-1 text-caption font-semibold text-ink-3">Fora do caminho principal</p>
        <Bars items={auxiliary} maximum={maximum} total={total} color="var(--ui-ink-4)" />
      </div>}
    </>}
    <Link href="/crm" className="mt-auto inline-flex min-h-tap items-center self-start text-caption font-semibold text-brand-ink md:min-h-9">Abrir o funil no CRM →</Link>
  </div>;
}
