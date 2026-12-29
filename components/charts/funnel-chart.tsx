import { plural } from '@/lib/labels';
import Link from 'next/link';

export type FunnelItem = { label: string; leads: number };

function Bars({ items, maximum, total, color }: { items: FunnelItem[]; maximum: number; total: number; color: string }) {
  return <ul className="grid gap-1.5">
    {items.map((item) => <li key={item.label} title={`${item.label}: ${item.leads} de ${plural(total, 'empresa', 'empresas')}`}
      className="grid grid-cols-[minmax(96px,8.5rem)_minmax(0,1fr)_3.5rem] items-center gap-3 rounded-md px-1 py-0.5 text-xs transition-colors hover:bg-white/[0.04]">
      <span className="truncate text-white/70">{item.label}</span>
      {/* Centred bars give the funnel its shape while keeping lengths comparable. */}
      <span className="flex h-6 justify-center" aria-hidden="true">
        <span className="block h-full rounded-[4px]" style={{ width: item.leads ? `${Math.max(1.5, item.leads / maximum * 100)}%` : '2px', background: item.leads ? color : 'rgba(255,255,255,0.15)' }} />
      </span>
      <span className="text-right tabular-nums"><strong className="text-sm font-semibold text-white">{item.leads}</strong>
        <span className="block text-[10px] text-white/35">{total ? Math.round(item.leads / total * 100) : 0}%</span></span>
    </li>)}
  </ul>;
}

export function FunnelChart({ main, auxiliary }: { main: FunnelItem[]; auxiliary: FunnelItem[] }) {
  const all = [...main, ...auxiliary];
  const total = all.reduce((sum, item) => sum + item.leads, 0);
  const maximum = Math.max(1, ...all.map((item) => item.leads));
  return <div className="mt-4 flex flex-1 flex-col gap-4">
    <p className="flex items-baseline gap-2"><strong className="text-3xl font-semibold tracking-tight text-white">{total}</strong><span className="text-xs text-white/50">{total === 1 ? 'empresa' : 'empresas'} no CRM</span></p>
    <Bars items={main} maximum={maximum} total={total} color="#7a9e12" />
    {auxiliary.length > 0 && <div className="border-t border-white/[0.07] pt-3">
      <p className="mb-1.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-white/35">Fora do caminho principal</p>
      <Bars items={auxiliary} maximum={maximum} total={total} color="#6b7280" />
    </div>}
    <Link href="/crm" className="mt-auto text-xs font-medium text-[var(--atelier-green)] hover:text-white">Abrir o funil no CRM →</Link>
  </div>;
}
