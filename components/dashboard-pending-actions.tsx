import Link from 'next/link';
import { ArrowRightIcon, CalendarCheckIcon, ChatsCircleIcon, ClockIcon, PaperPlaneTiltIcon, WarningIcon } from '@phosphor-icons/react/dist/ssr';

import type { DashboardPendingAction } from '@/lib/dashboard-pending-actions';

const groups = [
  { kind: 'MEETING_OVERDUE', title: 'Registrar resultado', hint: 'Reunião já passou', color: 'var(--ui-danger)', Icon: WarningIcon },
  { kind: 'MEETING_UNSCHEDULED', title: 'Agendar reunião', hint: 'Sem data marcada', color: 'var(--ui-warning)', Icon: CalendarCheckIcon },
  { kind: 'STALE_CONVERSATION', title: 'Retomar conversa', hint: 'Conversa parada', color: 'var(--ui-brand-ink)', Icon: ChatsCircleIcon },
  { kind: 'STALE_QUALIFIED', title: 'Definir próximo passo', hint: 'Proposta ou reunião', color: 'var(--ui-ink-3)', Icon: PaperPlaneTiltIcon },
  { kind: 'MEETING_SOON', title: 'Reunião em 24h', hint: 'Preparar o encontro', color: 'var(--ui-info)', Icon: ClockIcon }
] as const;

const visiblePerGroup = 4;

function ActionItem({ action, color, longest }: { action: DashboardPendingAction; color: string; longest: number }) {
  return <li>
    <Link href={`/crm?lead=${encodeURIComponent(action.leadId)}`} title={action.detail}
      className="group flex min-h-tap flex-col justify-center rounded-control px-2 py-1.5 hover:bg-surface-2">
      <span className="flex items-center justify-between gap-2">
        <strong className="min-w-0 text-body font-medium text-ink [overflow-wrap:anywhere]">{action.leadName}</strong>
        {action.idleDays === undefined
          ? <ArrowRightIcon size={14} className="shrink-0 text-ink-4" aria-hidden="true" />
          : <span className="shrink-0 text-caption tabular-nums text-ink-3">{action.idleDays} dias</span>}
      </span>
      {/* How long it has been waiting, relative to the oldest one. */}
      {action.idleDays !== undefined && <span aria-hidden="true" className="mt-1.5 block h-1 rounded-full bg-surface-3">
        <span className="block h-full rounded-full" style={{ width: `${Math.max(6, action.idleDays / longest * 100)}%`, background: color }} />
      </span>}
      <span className="sr-only">{action.stage} · {action.title}. {action.detail}</span>
    </Link>
  </li>;
}

export function DashboardPendingActions({ actions }: { actions: DashboardPendingAction[] }) {
  if (actions.length === 0) return null;

  const present = groups.map((group) => ({
    ...group,
    // The longest wait comes first inside each group.
    actions: actions.filter((action) => action.kind === group.kind).sort((first, second) => (second.idleDays ?? 0) - (first.idleDays ?? 0))
  })).filter((group) => group.actions.length > 0);
  const longest = Math.max(1, ...actions.map((action) => action.idleDays ?? 0));

  return <section aria-labelledby="dashboard-pending-actions-title" className="flex min-w-0 flex-col rounded-card bg-surface-1 p-4 shadow-raised md:p-5">
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h2 id="dashboard-pending-actions-title" className="text-headline font-semibold text-ink">Ações pendentes</h2>
        <p className="mt-0.5 text-caption text-ink-3">O que precisa de você agora, por tipo de ação.</p>
      </div>
      <p className="flex items-baseline gap-2"><strong className="text-title font-semibold text-ink">{actions.length}</strong><span className="text-caption text-ink-3">{actions.length === 1 ? 'empresa' : 'empresas'}</span></p>
    </div>

    <div className="mt-3 flex h-3 gap-0.5 overflow-hidden rounded-full" role="img" aria-label={present.map((group) => `${group.title}: ${group.actions.length}`).join(', ')}>
      {present.map((group) => <span key={group.kind} title={`${group.title}: ${group.actions.length}`} style={{ flexGrow: group.actions.length, flexBasis: 0, minWidth: 6, background: group.color }} />)}
    </div>

    <div className="mt-4 grid gap-x-5 gap-y-4 [grid-template-columns:repeat(auto-fit,minmax(min(230px,100%),1fr))]">
      {present.map((group) => <div key={group.kind} className="min-w-0 border-t border-line pt-3">
        <div className="flex items-center justify-between gap-2 px-2">
          <span className="flex min-w-0 items-center gap-2">
            <group.Icon size={17} color={group.color} weight="fill" aria-hidden="true" />
            <span className="min-w-0">
              <h3 className="text-caption font-semibold text-ink">{group.title}</h3>
              <span className="block text-caption text-ink-3">{group.hint}</span>
            </span>
          </span>
          <strong className="text-headline font-semibold tabular-nums text-ink">{group.actions.length}</strong>
        </div>
        <ul className="mt-2">
          {group.actions.slice(0, visiblePerGroup).map((action) => <ActionItem key={action.leadId} action={action} color={group.color} longest={longest} />)}
        </ul>
        {group.actions.length > visiblePerGroup && <details>
          <summary className="flex min-h-tap cursor-pointer list-none items-center px-2 text-caption font-semibold text-brand-ink desk:min-h-9">
            Ver mais {group.actions.length - visiblePerGroup}
          </summary>
          <ul>{group.actions.slice(visiblePerGroup).map((action) => <ActionItem key={action.leadId} action={action} color={group.color} longest={longest} />)}</ul>
        </details>}
      </div>)}
    </div>
  </section>;
}
