'use client';

import { useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { AnimatePresence, motion } from 'motion/react';
import { CaretRightIcon, CheckIcon, ClockIcon, PhoneIcon, WhatsappLogoIcon } from '@phosphor-icons/react';

import { springs } from './motion-primitives';
import { Button, buttonClass, Card, EmptyState, Field, PageHeading, Spinner } from './ui';
import { Menu } from './ui/menu';
import { SegmentedControl } from './ui/segmented-control';
import { Sheet } from './ui/sheet';
import { useToast } from './ui/toast';
import { contactProps, dateTimeLabel } from '@/lib/contact-outcome';
import { addDays, saoPauloDay } from '@/lib/sao-paulo';
import {
  filterQueue, queueFilterCookie, queueSections, sectionOfTier, snoozeAt, snoozeChoices,
  type QueueFilter, type QueueItem, type Reason
} from '@/lib/today';

type Undo = () => Promise<void>;

async function send(url: string, method: 'PATCH' | 'POST' | 'GET', body?: unknown) {
  const response = await fetch(url, { method, cache: 'no-store', ...(body ? { headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) } : {}) });
  const data = await response.json().catch(() => ({})) as Record<string, any>;
  if (!response.ok) {
    // The version locks answer with a code and no sentence.
    throw new Error(response.status === 409 ? 'Essa empresa mudou em outro lugar. A fila foi atualizada; tente de novo.' : data.error ?? 'Não foi possível salvar.');
  }
  return data;
}

const taskUrl = (id: string) => `/api/crm/tasks/${encodeURIComponent(id)}`;
const leadUrl = (id: string) => `/api/leads/${encodeURIComponent(id)}`;

/** Marks a return or a task as done, through the same routes as the funnel. */
async function complete(item: QueueItem, reason: Reason) {
  if (reason.kind === 'TASK') await send(taskUrl(reason.id), 'PATCH', { action: 'COMPLETE' });
  else await send(leadUrl(item.leadId), 'PATCH', { followUpAction: 'COMPLETE', followUpId: reason.id, expectedVersion: item.leadVersion });
}

/** Moves what is leading the company to another date. Returns how to take it back, when that is safe. */
async function postpone(item: QueueItem, reason: Reason, to: Date, memberId: string): Promise<Undo | undefined> {
  const previous = reason.at;
  const next = to.toISOString();

  if (reason.kind === 'TASK') {
    const { task } = await send(taskUrl(reason.id), 'PATCH', { action: 'UPDATE', dueDate: next, expectedUpdatedAt: reason.updatedAt });
    return async () => { await send(taskUrl(reason.id), 'PATCH', { action: 'UPDATE', dueDate: previous, expectedUpdatedAt: task.updatedAt }); };
  }
  if (reason.kind === 'MEETING') {
    const { lead } = await send(leadUrl(item.leadId), 'PATCH', { meetingAt: next, expectedVersion: item.leadVersion });
    return async () => { await send(leadUrl(item.leadId), 'PATCH', { meetingAt: previous, expectedVersion: lead.version }); };
  }
  if (reason.kind === 'FOLLOW_UP') {
    await send(leadUrl(item.leadId), 'PATCH', { followUpAction: 'RESCHEDULE', followUpId: reason.id, followUpAt: next, expectedVersion: item.leadVersion });
    // Rescheduling hands the return to whoever did it, so only one's own can go back as it was.
    if (reason.ownerId !== memberId) return undefined;
    return async () => {
      const { lead } = await send(leadUrl(item.leadId), 'GET');
      const moved = lead.followUps.find((followUp: { state: string; dueDate: string }) => followUp.state === 'PENDING' && followUp.dueDate === next);
      if (!moved) throw new Error('O retorno já mudou; nada foi desfeito.');
      await send(leadUrl(item.leadId), 'PATCH', { followUpAction: 'RESCHEDULE', followUpId: moved.id, followUpAt: previous, expectedVersion: lead.version });
    };
  }
  // Nothing was scheduled: putting it off is scheduling the contact.
  const { task } = await send('/api/crm/tasks', 'POST', {
    leadId: item.leadId, title: `Retornar para ${item.leadName}`.slice(0, 160), type: item.whatsappHref ? 'WHATSAPP' : 'PHONE',
    priority: 'NORMAL', assigneeId: memberId, dueDate: next
  });
  return async () => { await send(taskUrl(task.id), 'PATCH', { action: 'CANCEL' }); };
}

export function TodayQueue({ items, names, memberId, initialFilter, companyName, date, nextSteps }: {
  items: QueueItem[];
  names: Record<string, string>;
  memberId: string;
  initialFilter: QueueFilter;
  companyName: string;
  date: string;
  nextSteps: { isNew: boolean; darwinFoundToday: boolean } | null;
}) {
  const router = useRouter();
  const notify = useToast();
  const [filter, setFilter] = useState(initialFilter);
  const [saving, setSaving] = useState<string | null>(null);
  const [refreshing, startRefresh] = useTransition();
  const [picking, setPicking] = useState<QueueItem | null>(null);
  const [picked, setPicked] = useState('');

  const shown = filterQueue(items, filter, memberId);
  const mine = filterQueue(items, 'mine', memberId).length;
  const busy = saving !== null || refreshing;

  function choose(next: QueueFilter) {
    setFilter(next);
    document.cookie = `${queueFilterCookie}=${next}; path=/; max-age=31536000; samesite=lax`;
  }

  const reload = () => startRefresh(() => router.refresh());

  async function act(item: QueueItem, work: () => Promise<{ message: string; undo?: Undo }>) {
    if (busy) return;
    setSaving(item.leadId);
    try {
      const { message, undo } = await work();
      notify({
        message,
        onUndo: undo && (() => void undo()
          .then(() => notify({ message: 'Desfeito.' }))
          .catch((error: Error) => notify({ message: error instanceof TypeError ? 'Sem conexão. Não foi possível desfazer.' : error.message }))
          .finally(reload))
      });
    } catch (error) {
      notify({ message: error instanceof TypeError ? 'Sem conexão. Tente de novo.' : (error as Error).message });
    } finally {
      reload();
      setSaving(null);
    }
  }

  function putOff(item: QueueItem, option: string) {
    const reason = item.reasons[0];
    const timed = reason.kind === 'TASK' || reason.kind === 'FOLLOW_UP' || reason.kind === 'MEETING';
    const to = snoozeAt(option, new Date(), timed ? new Date(reason.at) : null);
    if (!to) return;
    void act(item, async () => ({
      undo: await postpone(item, reason, to, memberId),
      message: `${reason.kind === 'MEETING' ? 'Reunião remarcada' : reason.kind === 'TASK' || reason.kind === 'FOLLOW_UP' ? 'Adiado' : 'Retorno marcado'}: ${dateTimeLabel(to)}.`
    }));
  }

  const summary = !items.length ? date
    : `${date} · ${shown.length === 1 ? '1 empresa esperando' : `${shown.length} empresas esperando`}`;

  return <>
    <PageHeading eyebrow={companyName} title="Hoje" description={summary} />

    {items.length > 0 && <div className="!mt-4 space-y-2">
      <div className="sm:max-w-xs">
        <SegmentedControl label="De quem" value={filter} onChange={choose}
          options={[{ value: 'mine', label: `Minhas · ${mine}` }, { value: 'team', label: `Da equipe · ${items.length}` }]} />
      </div>
      <p className="text-caption text-ink-3">“Da equipe” mostra tudo, inclusive o que não tem responsável.</p>
    </div>}

    {!items.length && nextSteps && <NextSteps {...nextSteps} />}
    {items.length > 0 && !shown.length && <Card>
      <EmptyState title="Nada seu por agora" description={`${items.length === 1 ? '1 empresa espera' : `${items.length} empresas esperam`} por alguém da equipe.`}
        action={<Button variant="primary" onClick={() => choose('team')}>Ver as da equipe</Button>} />
    </Card>}

    {queueSections.map((section) => {
      const rows = shown.filter((item) => sectionOfTier(item.reasons[0].tier) === section);
      if (!rows.length) return null;
      return <section key={section} aria-label={section}>
        <h2 className="px-4 pb-2 text-caption font-semibold text-ink-3">{section} <span className="tabular-nums">{rows.length}</span></h2>
        <ul className="rounded-card bg-surface-1 shadow-raised">
          <AnimatePresence initial={false}>
            {rows.map((item) => <motion.li key={item.leadId} layout="position" transition={springs.ui} exit={{ opacity: 0 }} className="group/row px-4" data-company={item.leadName}>
              <CompanyRow item={item} names={names} memberId={memberId} first={item === shown[0]} saving={saving === item.leadId} busy={busy}
                onComplete={() => void act(item, async () => {
                  await complete(item, item.reasons[0]);
                  return { message: item.reasons[0].kind === 'TASK' ? 'Tarefa concluída.' : 'Retorno concluído.' };
                })}
                onPutOff={(option) => putOff(item, option)}
                onPickDate={() => { setPicked(''); setPicking(item); }} />
            </motion.li>)}
          </AnimatePresence>
        </ul>
      </section>;
    })}

    <Sheet open={picking !== null} onClose={() => setPicking(null)} title={picking?.reasons[0].kind === 'MEETING' ? 'Remarcar reunião' : 'Adiar para quando?'}
      description={picking ? <span className="[overflow-wrap:anywhere]">{picking.leadName}</span> : undefined}>
      <form className="mt-4 grid gap-4" onSubmit={(event) => { event.preventDefault(); const item = picking!; setPicking(null); putOff(item, picked); }}>
        <Field label="Nova data" type="date" required min={addDays(saoPauloDay(new Date()), 1).toISOString().slice(0, 10)} value={picked} onChange={(event) => setPicked(event.target.value)} />
        <div className="grid grid-cols-2 gap-3">
          <Button onClick={() => setPicking(null)}>Cancelar</Button>
          <Button type="submit" variant="primary">{picking?.reasons[0].kind === 'MEETING' ? 'Remarcar' : 'Adiar'}</Button>
        </div>
      </form>
    </Sheet>
  </>;
}

function ownerLabel(ownerId: string | null, names: Record<string, string>, memberId: string) {
  if (!ownerId) return 'Da equipe, sem responsável';
  return ownerId === memberId ? 'Sua' : `De ${names[ownerId]}`;
}

function CompanyRow({ item, names, memberId, first, saving, busy, onComplete, onPutOff, onPickDate }: {
  item: QueueItem;
  names: Record<string, string>;
  memberId: string;
  first: boolean;
  saving: boolean;
  busy: boolean;
  onComplete: () => void;
  onPutOff: (option: string) => void;
  onPickDate: () => void;
}) {
  const [reason, ...others] = item.reasons;
  const contact = contactProps(item.leadName, { leadId: item.leadId });
  const action = 'flex-1 px-3 md:flex-none';
  const later = reason.kind === 'MEETING' ? 'Remarcar' : 'Adiar';
  const done = reason.kind === 'TASK' || reason.kind === 'FOLLOW_UP';

  return <article aria-label={item.leadName} aria-busy={saving} className="border-t border-line py-3 group-first/row:border-t-0">
    <Link href={`/crm?lead=${encodeURIComponent(item.leadId)}`} className="-mx-1 flex min-h-tap items-start gap-2 rounded-control px-1 py-1 hover:bg-surface-2">
      <span className="min-w-0 flex-1">
        <span className="block text-headline font-semibold text-ink [overflow-wrap:anywhere]">{item.leadName}</span>
        <span className={`block text-body font-medium ${reason.tier === 1 ? 'text-danger' : 'text-ink-2'}`}>{reason.title}</span>
        {reason.detail ? <span className="block text-body text-ink-3 [overflow-wrap:anywhere]">{reason.detail}</span> : null}
        <span className="block text-caption text-ink-3 [overflow-wrap:anywhere]">
          {ownerLabel(reason.ownerId, names, memberId)}
          {others.length ? ` · Também: ${[...new Set(others.map((other) => other.summary))].join(', ')}` : ''}
        </span>
      </span>
      <CaretRightIcon size={16} aria-hidden="true" className="mt-1.5 shrink-0 text-ink-4" />
    </Link>
    <div className="mt-2 flex flex-wrap items-center gap-2">
      {item.whatsappHref ? <a href={item.whatsappHref} target="_blank" rel="noreferrer" {...contact} className={buttonClass(first ? 'primary' : 'secondary', action)}>
        <WhatsappLogoIcon size={18} aria-hidden="true" />WhatsApp
      </a> : null}
      {item.phoneHref ? <a href={item.phoneHref} {...contact} className={buttonClass(first && !item.whatsappHref ? 'primary' : 'secondary', action)}>
        <PhoneIcon size={18} aria-hidden="true" />Ligar
      </a> : null}
      {done ? <Button onClick={onComplete} disabled={busy} className={action}><CheckIcon size={18} aria-hidden="true" />Concluir</Button> : null}
      <Menu label={`${later} ${item.leadName}`} disabled={busy} triggerClassName={buttonClass('secondary', action)}
        icon={<><ClockIcon size={18} aria-hidden="true" />{later}</>}
        items={[
          ...snoozeChoices.map((choice) => ({ label: choice.label, onSelect: () => onPutOff(choice.value) })),
          { label: 'Escolher data…', onSelect: onPickDate }
        ]} />
      {saving ? <Spinner label="Salvando…" /> : null}
      {!item.whatsappHref && !item.phoneHref ? <span className="basis-full text-caption text-ink-3">Sem telefone cadastrado.</span> : null}
    </div>
  </article>;
}

function NextSteps({ isNew, darwinFoundToday }: { isNew: boolean; darwinFoundToday: boolean }) {
  const [title, description] = isNew
    ? ['Comece pela primeira empresa', 'Pesquise empresas e guarde no funil as que interessam. O que precisar de atenção aparece aqui, do mais urgente para o menos.']
    : darwinFoundToday
      ? ['Tudo em dia', 'O Darwin trouxe empresas novas hoje. Escolha quem abordar.']
      : ['Tudo em dia', 'Nenhum retorno, tarefa ou conversa esperando. É um bom momento para abordar empresas novas.'];
  return <Card>
    <EmptyState title={title} description={description} action={<span className="flex flex-wrap justify-center gap-2">
      {darwinFoundToday
        ? <Link href="/agentes" className={buttonClass('primary')}>Ver as empresas de hoje</Link>
        : <Link href="/pesquisa" className={buttonClass('primary')}>Pesquisar empresas</Link>}
      {darwinFoundToday ? <Link href="/pesquisa" className={buttonClass('secondary')}>Pesquisar empresas</Link> : null}
      <Link href="/crm" className={buttonClass(darwinFoundToday ? 'quiet' : 'secondary')}>Abrir o funil</Link>
    </span>} />
  </Card>;
}
