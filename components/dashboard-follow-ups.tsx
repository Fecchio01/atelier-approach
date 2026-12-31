import Link from 'next/link';
import { ArrowRightIcon, CalendarCheckIcon, CheckCircleIcon } from '@phosphor-icons/react/dist/ssr';

import type { MetricFollowUp } from '@/lib/metrics';

const visibleLimit = 3;

function shortDate(value: Date) {
  return new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo' }).format(value);
}

export function DashboardFollowUps({ followUps, empty, nameFor, overdue = false, upcoming = false }: {
  followUps: MetricFollowUp[];
  empty: string;
  nameFor: (id: string) => string;
  overdue?: boolean;
  upcoming?: boolean;
}) {
  const renderFollowUp = (followUp: MetricFollowUp) => {
    const companyName = followUp.lead?.name ?? 'Empresa sem nome';
    const details = <>
      <span className={`mt-0.5 flex size-8 shrink-0 items-center justify-center rounded-control ${overdue ? 'bg-danger/10 text-danger' : 'bg-brand-soft text-brand-ink'}`}>
        {overdue ? <CalendarCheckIcon size={17} weight="regular" aria-hidden="true" /> : <CheckCircleIcon size={17} weight="regular" aria-hidden="true" />}
      </span>
      <span className="min-w-0 flex-1">
        <strong className="block font-medium text-ink [overflow-wrap:anywhere]">{companyName}</strong>
        <span className="mt-0.5 block text-caption text-ink-3">{nameFor(followUp.ownerId)} · {overdue ? `Vencido em ${shortDate(followUp.dueDate)}` : upcoming ? `Retorno em ${shortDate(followUp.dueDate)}` : 'Retorno previsto para hoje'}</span>
      </span>
      <ArrowRightIcon className="mt-2 shrink-0 text-ink-4 group-hover:text-ink group-focus-visible:text-ink" size={15} aria-hidden="true" />
    </>;

    return <li key={followUp.id ?? `${followUp.lead?.id}-${followUp.dueDate.toISOString()}`} className="text-body">
      {followUp.lead?.id ? <Link href={`/crm?lead=${encodeURIComponent(followUp.lead.id)}`} aria-label={`Abrir ${companyName} no funil`} className="group flex min-h-tap items-start gap-3 py-3">
        {details}
      </Link> : <div className="flex items-start gap-3 py-3">{details}</div>}
    </li>;
  };

  const visibleFollowUps = followUps.slice(0, visibleLimit);
  const remainingFollowUps = followUps.slice(visibleLimit);

  return <ul className="mt-2 flex flex-1 flex-col divide-y divide-line">
    {followUps.length ? <>
      {visibleFollowUps.map(renderFollowUp)}
      {remainingFollowUps.length > 0 && <li className="py-2">
        <details>
          <summary className="flex min-h-tap cursor-pointer list-none items-center text-caption font-semibold text-brand-ink desk:min-h-9">
            Ver mais {remainingFollowUps.length} {remainingFollowUps.length === 1 ? 'empresa' : 'empresas'}
          </summary>
          <ul className="mt-1 divide-y divide-line">{remainingFollowUps.map(renderFollowUp)}</ul>
        </details>
      </li>}
    </> : <li className="flex flex-1 items-center py-3 text-body text-ink-3">{empty}</li>}
  </ul>;
}
