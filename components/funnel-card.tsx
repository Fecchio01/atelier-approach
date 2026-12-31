'use client';

import { memo, type PointerEvent as ReactPointerEvent } from 'react';
import { GlobeIcon, InstagramLogoIcon, PhoneIcon, WhatsappLogoIcon } from '@phosphor-icons/react/dist/ssr';

import { daysInStage, daysInStageLabel, formatCardValue } from '@/lib/crm-card';
import { displayCompanyName } from '@/lib/display-name';
import { normalizeFunnelStage, stageLabels, type FunnelStage } from '@/lib/funnel';
import { planMove } from '@/lib/crm-move';
import { dateTimeLabel } from '@/lib/contact-outcome';
import { discardReasonText } from '@/lib/discard-reasons';
import { Menu, type MenuItem } from './ui/menu';
import type { CrmLead } from './kanban-board';

const targets: { stage: FunnelStage; label: string }[] = [
  ...(['CONTACTED', 'IN_CONVERSATION', 'QUALIFIED', 'PROPOSAL'] as const).map((stage) => ({ stage, label: stageLabels[stage] })),
  { stage: 'MEETING', label: 'Reunião (informar data)' },
  { stage: 'FOLLOW_UP', label: stageLabels.FOLLOW_UP },
  { stage: 'WON', label: 'Ganho (registrar venda)' },
  { stage: 'NO_RESPONSE', label: stageLabels.NO_RESPONSE },
  { stage: 'DISCARDED', label: 'Descartar (lixeira)' }
];

const date = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', day: 'numeric', month: 'short' });
const channels = [
  ['whatsapp', 'WhatsApp', WhatsappLogoIcon],
  ['instagram', 'Instagram', InstagramLogoIcon],
  ['website', 'Site', GlobeIcon],
  ['phone', 'Telefone', PhoneIcon]
] as const;

export const FunnelCard = memo(function FunnelCard({ lead, ownerName, now, pending, onOpen, onMove, onPointerDown }: {
  lead: CrmLead;
  ownerName: string | null;
  now: number;
  pending: boolean;
  onOpen: (id: string) => void;
  onMove: (id: string, stage: FunnelStage) => void;
  onPointerDown: (event: ReactPointerEvent<HTMLElement>, id: string) => void;
}) {
  const name = displayCompanyName(lead.name);
  const stage = normalizeFunnelStage(lead.stage);
  const origin = lead.followUpOriginStage ?? lead.followUps.find((item) => item.state === 'PENDING')?.returnStage;
  const action = lead.nextAction;
  const late = Boolean(action && !action.done && Date.parse(action.at) < now);
  const value = formatCardValue(lead.cardValue);
  const days = lead.stageEnteredAt ? daysInStage(lead.stageEnteredAt, now) : 0;
  const reachable = channels.filter(([field]) => lead[field]);
  const items: MenuItem[] = [
    { label: 'Abrir ficha', onSelect: () => onOpen(lead.id) },
    ...targets.filter((target) => planMove(lead.stage, target.stage) !== 'none').map((target, index) => ({
      label: target.label,
      heading: index === 0 ? 'Mover para' : undefined,
      danger: target.stage === 'DISCARDED',
      onSelect: () => onMove(lead.id, target.stage)
    }))
  ];

  return <div data-card={lead.id} aria-busy={pending || undefined} onPointerDown={pending ? undefined : (event) => onPointerDown(event, lead.id)} className="relative cursor-grab select-none rounded-card bg-surface-1 shadow-raised [-webkit-touch-callout:none]">
    <button id={`lead-${lead.id}`} data-lead-id={lead.id} type="button" aria-label={`Abrir detalhes de ${name}`} aria-describedby={`lead-${lead.id}-facts`} onClick={() => onOpen(lead.id)} className="block w-full cursor-[inherit] rounded-card p-3 text-left hover:bg-surface-2">
      <span className="block min-h-6 pr-8 text-body font-semibold leading-snug text-ink [overflow-wrap:anywhere]">{name}</span>
      <span id={`lead-${lead.id}-facts`} className="mt-1 grid gap-1 text-caption text-ink-3">
        {pending ? <span role="status" className="font-semibold text-brand-ink">Salvando etapa…</span> : null}
        {stage === 'DISCARDED' && lead.discard ? <span className="break-words font-medium text-ink-2">Motivo: {discardReasonText(lead.discard)}</span> : null}
        {stage === 'FOLLOW_UP' && origin ? <span>Veio de {stageLabels[normalizeFunnelStage(origin)]}</span> : null}
        {action
          ? <span className={`break-words font-medium ${late ? 'text-danger' : 'text-ink-2'}`}>{action.label}<span suppressHydrationWarning className="block">{action.label === 'Reunião' ? dateTimeLabel(new Date(action.at)) : date.format(new Date(action.at))}{late ? ' · atrasada' : ''}</span></span>
          : <span className="text-ink-4">Sem próxima ação</span>}
        {value || ownerName ? <span className="flex flex-wrap gap-x-2">
          {value ? <span className="font-semibold tabular-nums text-ink">{value}</span> : null}
          {ownerName ? <span className="break-words">{ownerName}</span> : null}
        </span> : null}
        <span className="flex flex-wrap items-center justify-between gap-x-2 gap-y-1">
          {lead.stageEnteredAt ? <span suppressHydrationWarning className={days >= 7 && stage !== 'DISCARDED' ? 'font-medium text-warning' : 'text-ink-4'}>{daysInStageLabel(lead.stageEnteredAt, now)}</span> : null}
          {lead.activities.length ? null : <span className="text-ink-4">Sem contato</span>}
          {reachable.length ? <span role="img" aria-label={`Canais disponíveis: ${reachable.map(([, label]) => label).join(', ')}`} className="ml-auto flex gap-1.5 text-ink-4">
            {reachable.map(([field, , Icon]) => <Icon key={field} size={15} aria-hidden="true" />)}
          </span> : null}
        </span>
      </span>
    </button>
    <div data-no-drag className="absolute right-0.5 top-0.5">
      <Menu label={`Opções de ${name}`} items={items} />
    </div>
  </div>;
});
