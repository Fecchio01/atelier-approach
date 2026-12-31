/*
 * A proposal as the customer sees it: white paper in the company's colours, in both themes.
 * Draws only what a `ProposalDocument` carries, so it serves the preview and the public page.
 */
import { proposalColors } from '@/lib/proposals/colors';
import type { ProposalDocument } from '@/lib/proposals/document';
import { day, money } from '@/lib/proposals/input';

export function ProposalSheet({ proposal, label = 'Prévia da proposta' }: { proposal: ProposalDocument; label?: string }) {
  const { company } = proposal;
  const colors = proposalColors(company);
  const muted = { color: colors.muted };
  const totals = [
    ...(proposal.oneTimeCents || !proposal.monthlyCents ? [['Pagamento único', money(proposal.oneTimeCents)]] : []),
    ...(proposal.monthlyCents ? [['Mensal', `${money(proposal.monthlyCents)} por mês`]] : [])
  ];
  return <article aria-label={label} className="min-w-0 overflow-hidden rounded-card shadow-raised [overflow-wrap:anywhere]" style={{ background: '#ffffff', color: colors.ink }}>
    <header className="flex items-center gap-3 px-5 py-5" style={{ background: colors.band, color: colors.onBand }}>
      {company.logo ? <span className="shrink-0 rounded-control p-2" style={{ background: company.logoTone === 'light' ? '#161618' : '#ffffff' }}>
        {/* A data URL kept with the version: there is nothing for next/image to optimise. */}
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={company.logo} alt="" className="max-h-10 w-auto max-w-28 object-contain" />
      </span> : null}
      <p className="min-w-0 text-headline font-semibold">{company.name}</p>
    </header>
    <div className="grid gap-4 px-5 pb-5 pt-4">
      <div>
        <p className="text-caption font-semibold" style={{ color: colors.accent }}>Proposta comercial</p>
        <p className="text-title font-semibold">{proposal.customerName}</p>
        <p className="text-caption" style={muted}>Emitida em {day(proposal.issuedAt)}{proposal.validUntil ? ` · válida até ${day(proposal.validUntil)}` : ''}</p>
        {proposal.deliveryTime ? <p className="text-caption" style={muted}>Prazo: {proposal.deliveryTime}</p> : null}
      </div>
      <ul>{proposal.items.map((item, index) => <li key={index} className="grid gap-1 border-t py-3" style={{ borderColor: colors.line }}>
        <div className="flex flex-wrap items-baseline justify-between gap-x-3">
          <p className="min-w-0 flex-1 basis-40 text-body font-semibold">{item.name}</p>
          <p className="ml-auto text-body font-semibold tabular-nums">{money(item.totalCents)}</p>
        </div>
        <p className="text-caption" style={muted}>{item.quantity > 1 ? `${item.quantity} × ${money(item.unitCents)} · ` : ''}{item.billingType === 'MONTHLY' ? 'por mês' : 'pagamento único'}</p>
        {item.description ? <p className="whitespace-pre-line text-caption" style={muted}>{item.description}</p> : null}
      </li>)}</ul>
      <dl className="grid gap-2 border-l-4 px-4 py-3" style={{ background: colors.soft, borderColor: colors.band }}>
        {totals.map(([label, value]) => <div key={label} className="flex flex-wrap items-baseline justify-between gap-x-3">
          <dt className="text-caption" style={muted}>{label}</dt>
          <dd className="ml-auto text-headline font-semibold tabular-nums" style={{ color: colors.brandText }}>{value}</dd>
        </div>)}
      </dl>
      {proposal.notes ? <div>
        <p className="text-body font-semibold">Condições e observações</p>
        <p className="whitespace-pre-line text-caption" style={muted}>{proposal.notes}</p>
      </div> : null}
    </div>
  </article>;
}
