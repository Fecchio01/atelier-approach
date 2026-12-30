'use client';

import { useState } from 'react';
import { ArrowCounterClockwiseIcon, ChatTextIcon, SparkleIcon, WhatsappLogoIcon, XIcon } from '@phosphor-icons/react';

import { contactProps } from '@/lib/contact-outcome';
import { whatsappMessageHref } from '@/lib/contact-links';
import { Button, buttonClass, Spinner, TextArea } from './ui';

type Ready = { id: string; title: string; niche: string; text: string };
type Loaded = { templates: Ready[]; canSuggest: boolean };

const offline = 'Sem conexão. Tente de novo.';

async function answer<T>(url: string, init: RequestInit, failure: string): Promise<T> {
  const response = await fetch(url, init).catch(() => { throw new Error(offline); });
  const payload = await response.json().catch(() => ({})) as T & { error?: string };
  if (!response.ok) throw new Error(payload.error ?? failure);
  return payload;
}

/** The ready messages of one company: choose, edit and open WhatsApp. Nothing is sent from here. */
export function MessageComposer({ leadId, companyName, whatsapp, phone, closed }: {
  leadId: string;
  companyName: string;
  whatsapp: string | null | undefined;
  phone: string | null | undefined;
  /** Won or discarded: sending does not ask "Como foi?". */
  closed: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [chosen, setChosen] = useState('');
  // Kept per message, so looking at another one never throws away what was typed.
  const [typed, setTyped] = useState<Record<string, string>>({});
  const [before, setBefore] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const route = `/api/leads/${encodeURIComponent(leadId)}/messages`;

  async function load() {
    setOpen(true); setError('');
    try {
      const next = await answer<Loaded>(route, { cache: 'no-store' }, 'Não foi possível carregar as mensagens.');
      setLoaded(next);
      setChosen((current) => next.templates.some(({ id }) => id === current) ? current : next.templates[0]?.id ?? '');
    } catch (failure) {
      setError((failure as Error).message);
    }
  }

  const text = typed[chosen] ?? loaded?.templates.find(({ id }) => id === chosen)?.text ?? '';

  async function suggest() {
    const id = chosen;
    setBusy(true); setError('');
    try {
      const next = await answer<{ text: string }>(`${route}/suggest`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ draft: text }) }, 'O Darwin não conseguiu sugerir agora. Seu texto continua como estava.');
      setBefore((current) => ({ ...current, [id]: text }));
      setTyped((current) => ({ ...current, [id]: next.text }));
    } catch (failure) {
      setError((failure as Error).message);
    } finally {
      setBusy(false);
    }
  }

  function restore() {
    setTyped((current) => ({ ...current, [chosen]: before[chosen] }));
    setBefore(({ [chosen]: _used, ...rest }) => rest);
  }

  if (!open) {
    return <Button onClick={() => void load()}><ChatTextIcon size={18} aria-hidden="true" />Mensagens prontas</Button>;
  }

  return <section aria-label="Mensagens prontas" className="grid min-w-0 gap-3 rounded-card bg-surface-1 py-3 pl-4 pr-3">
    <div className="flex items-center justify-between gap-2">
      <h3 className="text-headline font-semibold text-ink">Mensagens prontas</h3>
      <button type="button" aria-label="Fechar mensagens prontas" onClick={() => setOpen(false)} className="-mr-1 flex size-tap shrink-0 items-center justify-center rounded-full text-ink-3 hover:bg-surface-2 hover:text-ink desk:size-9"><XIcon size={18} weight="bold" aria-hidden="true" /></button>
    </div>
    {!loaded ? error ? <>
      <p role="alert" className="text-body text-danger">{error}</p>
      <Button onClick={() => void load()}>Tentar novamente</Button>
    </> : <Spinner label="Carregando mensagens…" /> : <>
      {loaded.templates.length ? <div role="group" aria-label="Escolha a mensagem" className="flex flex-wrap gap-2">
        {loaded.templates.map(({ id, title }) => <button key={id} type="button" aria-pressed={id === chosen} disabled={busy} onClick={() => { setError(''); setChosen(id); }} className={`min-h-tap max-w-full rounded-full px-4 text-left text-body font-semibold [overflow-wrap:anywhere] desk:min-h-9 ${id === chosen ? 'bg-brand-soft text-brand-ink' : 'bg-surface-2 text-ink-3 hover:text-ink'}`}>{title}</button>)}
      </div> : <p className="text-body text-ink-3">Não há mensagem para este nicho. O dono ou um gestor cria em Configurações &gt; Comercial. Você pode escrever a sua abaixo.</p>}
      <TextArea label="Mensagem" rows={6} value={text} readOnly={busy} onChange={(event) => setTyped({ ...typed, [chosen]: event.target.value })}
        hint="Nada é enviado sozinho: o WhatsApp abre com o texto para você conferir." />
      {error ? <p role="alert" className="text-body text-danger">{error}</p> : null}
      <div className="flex flex-wrap gap-2">
        {text.trim() && !busy
          ? <a href={whatsappMessageHref(whatsapp, phone, text)} target="_blank" rel="noreferrer" {...(closed ? {} : contactProps(companyName, { leadId }))} className={buttonClass('secondary', 'flex-1 sm:flex-none')}><WhatsappLogoIcon size={18} aria-hidden="true" />Abrir no WhatsApp</a>
          : <Button disabled className="flex-1 sm:flex-none"><WhatsappLogoIcon size={18} aria-hidden="true" />Abrir no WhatsApp</Button>}
        {loaded.canSuggest ? <Button variant="quiet" disabled={busy} onClick={() => void suggest()}>{busy ? <Spinner label="O Darwin está escrevendo…" /> : <><SparkleIcon size={18} aria-hidden="true" />Sugerir com o Darwin</>}</Button> : null}
        {before[chosen] !== undefined && !busy ? <Button variant="quiet" onClick={restore}><ArrowCounterClockwiseIcon size={18} aria-hidden="true" />Voltar ao meu texto</Button> : null}
      </div>
    </>}
  </section>;
}
