'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { CaretDownIcon, ChatCircleTextIcon, CircleNotchIcon, ClockIcon, PhoneXIcon } from '@phosphor-icons/react';

import { contactSavedEvent, dateTimeLabel, outcomeLabels, type ContactOutcome, type ContactTarget } from '@/lib/contact-outcome';
import { Button, Field } from './ui';
import { Sheet } from './ui/sheet';
import { useToast } from './ui/toast';

/** A contact link that was opened and not yet answered. */
type Pending = { id: string; owner: string; name: string; channel: 'WHATSAPP' | 'PHONE'; target: ContactTarget; at: number; leftAt: number | null };

// Kept in storage because phones often reload the page while the person is in another app.
export const pendingKey = 'arvello:contact-pending';
const lifetime = 30 * 60_000;
// Leaving has to follow the tap, and last long enough to have said something.
const departureWindow = 60_000;
const minimumAway = 3_000;

function read(): Pending | null {
  try { return JSON.parse(window.localStorage.getItem(pendingKey) ?? 'null') as Pending | null; } catch { return null; }
}
function write(pending: Pending | null) {
  try {
    if (pending) window.localStorage.setItem(pendingKey, JSON.stringify(pending));
    else window.localStorage.removeItem(pendingKey);
  } catch { /* Without storage the question is simply not asked. */ }
}

const choices: { outcome: ContactOutcome; hint: string; chosenHint: string; Icon: typeof ClockIcon }[] = [
  { outcome: 'REPLIED', hint: 'A conversa começou', chosenHint: 'Com retorno na data escolhida', Icon: ChatCircleTextIcon },
  { outcome: 'NO_REPLY', hint: 'Retorno em 2 dias úteis', chosenHint: 'Retorno na data escolhida', Icon: PhoneXIcon },
  { outcome: 'CALL_LATER', hint: 'Amanhã às 9h', chosenHint: 'Na data escolhida', Icon: ClockIcon }
];

/** "Como foi?", asked once after coming back from WhatsApp or a call. */
export function ContactPrompt({ account }: { account: string }) {
  // Nothing to draw on the server: the question depends on what this browser did.
  const [mounted, setMounted] = useState(false);
  useEffect(() => setMounted(true), []);
  return mounted ? <Question account={account} /> : null;
}

function Question({ account }: { account: string }) {
  const router = useRouter();
  const notify = useToast();
  const [open, setOpen] = useState<Pending | null>(null);
  const [saving, setSaving] = useState<ContactOutcome | null>(null);
  const [error, setError] = useState('');
  const [detailed, setDetailed] = useState(false);
  const [date, setDate] = useState('');
  const [time, setTime] = useState('');
  const [note, setNote] = useState('');
  const inFlight = useRef(false);

  const show = useCallback((pending: Pending) => {
    setOpen((current) => {
      if (current?.id === pending.id) return current;
      setError(''); setDetailed(false); setDate(''); setTime(''); setNote('');
      return pending;
    });
  }, []);

  useEffect(() => {
    // A reload also reports the page as hidden; that is not leaving for another app.
    let unloading = false;

    const tapped = (event: MouseEvent) => {
      const link = (event.target as Element | null)?.closest?.('a[data-contact]');
      if (!link) return;
      try {
        const { name, target } = JSON.parse(link.getAttribute('data-contact')!) as Pick<Pending, 'name' | 'target'>;
        write({ id: crypto.randomUUID(), owner: account, name, target, channel: link.getAttribute('href')?.startsWith('tel:') ? 'PHONE' : 'WHATSAPP', at: Date.now(), leftAt: null });
      } catch { /* A link without a readable company is just a link. */ }
    };
    const left = () => {
      const pending = read();
      if (!pending || pending.leftAt || Date.now() - pending.at > departureWindow) return;
      write({ ...pending, leftAt: Date.now() });
    };
    const back = () => {
      if (document.visibilityState !== 'visible') return;
      const pending = read();
      if (!pending) return;
      if (pending.owner !== account || Date.now() - pending.at > lifetime) return write(null);
      if (!pending.leftAt) return;
      if (Date.now() - pending.leftAt < minimumAway) return write({ ...pending, leftAt: null });
      show(pending);
    };
    const visibility = () => {
      if (document.visibilityState === 'visible') back();
      else if (!unloading) left();
    };
    // On a phone, system dialogs take the focus without the person going anywhere.
    const blurred = () => { if (!window.matchMedia('(pointer: coarse)').matches) left(); };
    const hiding = () => { unloading = true; };
    const shown = () => { unloading = false; back(); };
    // Answered or dismissed in another tab.
    const changed = (event: StorageEvent) => {
      if (event.key === pendingKey) setOpen((current) => current && read()?.id !== current.id ? null : current);
    };

    back();
    document.addEventListener('click', tapped, true);
    document.addEventListener('visibilitychange', visibility);
    window.addEventListener('blur', blurred);
    window.addEventListener('focus', back);
    window.addEventListener('pagehide', hiding);
    window.addEventListener('pageshow', shown);
    window.addEventListener('storage', changed);
    return () => {
      document.removeEventListener('click', tapped, true);
      document.removeEventListener('visibilitychange', visibility);
      window.removeEventListener('blur', blurred);
      window.removeEventListener('focus', back);
      window.removeEventListener('pagehide', hiding);
      window.removeEventListener('pageshow', shown);
      window.removeEventListener('storage', changed);
    };
  }, [account, show]);

  function close() {
    if (open && read()?.id === open.id) write(null);
    setOpen(null);
  }

  function saved(detail: { leadId: string; target: ContactTarget; undone: boolean }) {
    window.dispatchEvent(new CustomEvent(contactSavedEvent, { detail }));
    router.refresh();
  }

  async function undo(id: string, target: ContactTarget) {
    try {
      const response = await fetch(`/api/contacts/${id}`, { method: 'DELETE' });
      const data = await response.json() as { leadId?: string; error?: string };
      if (!response.ok) return notify({ message: data.error ?? 'Não foi possível desfazer.' });
      notify({ message: 'Registro desfeito.' });
      saved({ leadId: data.leadId!, target, undone: true });
    } catch {
      notify({ message: 'Sem conexão. Não foi possível desfazer.', onUndo: () => void undo(id, target) });
    }
  }

  async function answer(pending: Pending, outcome: ContactOutcome) {
    if (inFlight.current) return;
    inFlight.current = true;
    setSaving(outcome);
    setError('');
    try {
      // The same id on every try: the server registers it only once.
      const response = await fetch('/api/contacts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ requestId: pending.id, channel: pending.channel, target: pending.target, outcome, date: date || null, time: (date && time) || null, note: note.trim() || null })
      });
      const data = await response.json() as { leadId?: string; nextAt?: string | null; error?: string };
      if (!response.ok) throw new Error(data.error ?? 'Não foi possível registrar o contato.');
      close();
      notify({
        message: data.nextAt ? `Registrado. Retorno: ${dateTimeLabel(new Date(data.nextAt))}.` : 'Conversa registrada.',
        onUndo: () => void undo(pending.id, pending.target)
      });
      saved({ leadId: data.leadId!, target: pending.target, undone: false });
    } catch (failure) {
      setError(failure instanceof TypeError ? 'Sem conexão. Tente de novo.' : (failure as Error).message);
    } finally {
      inFlight.current = false;
      setSaving(null);
    }
  }

  return <Sheet open={open !== null} onClose={close} title="Como foi?" description={open ? <span className="[overflow-wrap:anywhere]">{open.channel === 'PHONE' ? 'Ligação' : 'WhatsApp'} · {open.name}</span> : undefined}>
    {open ? <>
      <ul className="mt-4 rounded-card bg-surface-2">
        {choices.map(({ outcome, hint, chosenHint, Icon }) => <li key={outcome} className="group/row px-1">
          <button type="button" disabled={saving !== null} onClick={() => void answer(open, outcome)} className="flex min-h-16 w-full items-center gap-3 rounded-control px-3 py-2 text-left hover:bg-surface-3 disabled:opacity-60">
            {saving === outcome
              ? <CircleNotchIcon size={22} className="shrink-0 animate-spin text-brand-ink motion-reduce:animate-none" aria-hidden="true" />
              : <Icon size={22} className="shrink-0 text-brand-ink" aria-hidden="true" />}
            <span className="min-w-0"><span className="block text-headline font-semibold">{outcomeLabels[outcome]}</span><span className="block text-caption text-ink-3">{date ? chosenHint : hint}</span></span>
          </button>
        </li>)}
      </ul>
      {error ? <p role="alert" className="mt-3 text-body text-danger">{error}</p> : null}
      <button type="button" aria-expanded={detailed} onClick={() => setDetailed((value) => !value)} className="mt-2 flex min-h-tap w-full items-center justify-between gap-2 rounded-control px-3 text-body text-ink-2 hover:bg-surface-2">
        Data e anotação (opcional)
        <CaretDownIcon size={16} aria-hidden="true" className={`text-ink-3 transition-transform motion-reduce:transition-none ${detailed ? 'rotate-180' : ''}`} />
      </button>
      {detailed ? <div className="grid gap-3 pt-1">
        <div className="grid grid-cols-[minmax(0,3fr)_minmax(0,2fr)] gap-3">
          <Field label="Data do retorno" type="date" value={date} onChange={(event) => setDate(event.target.value)} />
          <Field label="Hora" type="time" value={time} onChange={(event) => setTime(event.target.value)} disabled={!date} />
        </div>
        <p className="-mt-1.5 text-caption text-ink-3">Sem hora, fica às 9h.</p>
        <Field label="Anotação" value={note} maxLength={500} onChange={(event) => setNote(event.target.value)} placeholder="Ex.: falar com a Ana" />
      </div> : null}
      <Button variant="quiet" onClick={close} disabled={saving !== null} className="mt-2 w-full">Agora não</Button>
    </> : null}
  </Sheet>;
}
