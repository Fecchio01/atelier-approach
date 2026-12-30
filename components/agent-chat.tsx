'use client';

import { FormEvent, useEffect, useRef, useState } from 'react';
import { CopyIcon, PaperPlaneTiltIcon, XIcon } from '@phosphor-icons/react';
import { DarwinAvatar } from './darwin-avatar';
import { Button, fieldClass, Spinner } from './ui';

type ChatSources = {
  preparedAt: string;
  researchDate: string;
  scheduledTime: string;
  researchAvailable: boolean;
  researchStatus: 'QUEUED' | 'RUNNING' | 'COMPLETED' | 'FAILED' | 'CANCELLED' | null;
  researchCandidates: number;
  reportFrom: string | null;
  reportTo: string | null;
  reportAvailable: boolean;
  engine: 'GEMINI' | 'LOCAL';
  localReason?: 'DISABLED' | 'ERROR' | 'QUOTA';
  lead: { id: string; name: string; category: string | null; stage: string; hasWebsite: boolean; hasInstagram: boolean; hasWhatsapp: boolean } | null;
};

type Message = { id: string; role: 'user' | 'assistant'; text: string; draftText?: string; sources?: ChatSources };

const quickQuestions = [
  'A pesquisa de hoje já rodou?',
  'Resume nosso relatório semanal.',
  'O que merece atenção no funil?',
  'Me dê uma dica de abordagem.'
];

/**
 * The conversation with Darwin. It has no button of its own: the menu, the phone
 * header and the search open it with `atelier:open-darwin`, optionally with a question.
 */
export function AgentChat() {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [selectedLead, setSelectedLead] = useState<{ id: string; name: string } | null>(null);
  const [copiedDraftId, setCopiedDraftId] = useState<string | null>(null);
  const dialogRef = useRef<HTMLDialogElement>(null);
  const panelRef = useRef<HTMLElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const messagesRef = useRef<HTMLDivElement>(null);
  const requestRef = useRef<AbortController | null>(null);
  const sessionRef = useRef(0);
  const sendRef = useRef<(text: string) => Promise<void>>(async () => {});
  function cancelPendingRequest() {
    sessionRef.current += 1;
    requestRef.current?.abort();
    requestRef.current = null;
    setLoading(false);
  }

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
      if (window.matchMedia('(min-width: 640px)').matches) inputRef.current?.focus();
      // On a phone the keyboard would cover the conversation: focus rests on the window.
      else panelRef.current?.focus();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  useEffect(() => {
    function handleOpenContext(event: Event) {
      const detail = (event as CustomEvent<{ leadId?: string; leadName?: string }>).detail;
      if (!detail?.leadId) return;
      cancelPendingRequest();
      setMessages([]);
      setSelectedLead({ id: detail.leadId, name: detail.leadName?.trim() || 'Empresa selecionada' });
      setError('');
      setOpen(true);
    }
    const openPlain = (event: Event) => {
      setOpen(true);
      const question = (event as CustomEvent<{ question?: string } | null>).detail?.question;
      if (question) void sendRef.current(question);
    };
    window.addEventListener('darwin:open-chat', handleOpenContext);
    window.addEventListener('atelier:open-darwin', openPlain);
    return () => {
      window.removeEventListener('darwin:open-chat', handleOpenContext);
      window.removeEventListener('atelier:open-darwin', openPlain);
    };
  }, []);

  useEffect(() => {
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    messagesRef.current?.scrollTo({ top: messagesRef.current.scrollHeight, behavior: reducedMotion ? 'auto' : 'smooth' });
  }, [messages, loading]);

  function closeChat() {
    cancelPendingRequest();
    setError('');
    setDraft('');
    setOpen(false);
  }

  async function sendMessage(text: string) {
    const message = text.trim().slice(0, 500);
    if (message.length < 2 || loading) return;
    const session = sessionRef.current;
    setMessages((current) => [...current, { id: crypto.randomUUID(), role: 'user', text: message }]);
    setDraft('');
    setError('');
    setLoading(true);
    const controller = new AbortController();
    requestRef.current = controller;
    try {
      const response = await fetch('/api/agents/chat', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({
          message,
          ...(selectedLead ? { leadId: selectedLead.id } : {}),
          conversation: messages.slice(-6).map(({ role, text }) => ({ role, text }))
        }),
        signal: controller.signal
      });
      const payload = await response.json() as { reply?: string; draftText?: string; sources?: ChatSources; error?: string };
      if (!response.ok || !payload.reply || !payload.sources) throw new Error(payload.error ?? 'Não foi possível consultar o agente.');
      if (session !== sessionRef.current) return;
      setMessages((current) => [...current, { id: crypto.randomUUID(), role: 'assistant', text: payload.reply!, draftText: payload.draftText, sources: payload.sources }]);
    } catch (sendError) {
      if (controller.signal.aborted || session !== sessionRef.current) return;
      setError(sendError instanceof Error ? sendError.message : 'Não foi possível enviar a pergunta.');
    } finally {
      if (session === sessionRef.current) setLoading(false);
      if (requestRef.current === controller) requestRef.current = null;
    }
  }

  // The window listener is set once; this keeps it on the current conversation.
  sendRef.current = sendMessage;

  function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void sendMessage(draft);
  }

  async function copyDraft(message: Message) {
    if (!message.draftText) return;
    try {
      await navigator.clipboard.writeText(message.draftText);
      setCopiedDraftId(message.id);
      window.setTimeout(() => setCopiedDraftId((current) => current === message.id ? null : current), 1800);
    } catch {
      setError('Não consegui copiar o rascunho. Selecione o texto e copie manualmente.');
    }
  }

  const clear = () => { cancelPendingRequest(); setMessages([]); setSelectedLead(null); setError(''); };

  return <dialog
    ref={dialogRef}
    id="agent-chat-dialog"
    data-ui="chat"
    aria-labelledby="agent-chat-title"
    onCancel={(event) => { event.preventDefault(); closeChat(); }}
    onClose={() => { if (open) closeChat(); }}
    onMouseDown={(event) => { if (event.target === event.currentTarget) closeChat(); }}
    className="fixed inset-0 m-0 h-dvh max-h-dvh w-full max-w-none border-0 bg-transparent p-0 text-ink backdrop:bg-scrim sm:left-auto sm:right-0 sm:w-[min(100%,28rem)]"
  >
    <section ref={panelRef} tabIndex={-1} className="ui-quiet-focus flex h-full min-h-0 flex-col bg-surface-1 shadow-float sm:border-l sm:border-line">
      <header className="flex items-center gap-3 border-b border-line px-4 py-3">
        <span className="flex size-11 shrink-0 items-center justify-center text-brand-ink"><DarwinAvatar size={36} /></span>
        <div className="min-w-0 flex-1">
          <h2 id="agent-chat-title" className="text-headline font-semibold text-ink">Darwin</h2>
          <p className="text-caption text-ink-3">Pesquisa · funil · metas</p>
        </div>
        {messages.length ? <Button variant="quiet" onClick={clear}>Limpar</Button> : null}
        <button type="button" onClick={closeChat} aria-label="Fechar conversa" className="flex size-tap shrink-0 items-center justify-center rounded-full text-ink-3 hover:bg-surface-3 hover:text-ink"><XIcon size={18} weight="bold" aria-hidden="true" /></button>
      </header>

      <div ref={messagesRef} role="log" aria-label="Conversa com Darwin" aria-live="polite" aria-relevant="additions" className="min-h-0 flex-1 space-y-3 overflow-y-auto overscroll-contain px-4 py-4">
        <p className="max-w-[92%] rounded-card bg-surface-2 px-3.5 py-3 text-body text-ink">{selectedLead ? `${selectedLead.name} está em contexto. Posso resumir ou preparar uma abordagem.` : 'Pergunte sobre a pesquisa, o funil ou suas metas. Também posso sugerir uma abordagem.'}</p>
        {selectedLead ? <div className="flex flex-wrap items-center justify-between gap-x-2 text-caption text-ink-3">
          <span className="min-w-0 [overflow-wrap:anywhere]">Empresa: <strong className="text-ink">{selectedLead.name}</strong></span>
          <Button variant="quiet" onClick={clear}>Remover contexto</Button>
        </div> : null}
        {!messages.length ? <div className="grid gap-2 pt-1">
          <p className="text-caption font-semibold text-ink-3">Perguntas rápidas</p>
          {(selectedLead ? ['O que sabemos desta empresa?', 'Preparar rascunho de abordagem', 'Qual próximo passo você sugere?'] : quickQuestions).map((question) => <Button key={question} className="!justify-start text-left !font-normal" onClick={() => void sendMessage(question)} disabled={loading}>{question}</Button>)}
        </div> : null}
        {messages.map((message) => <article key={message.id} className={`max-w-[94%] rounded-card px-3.5 py-3 ${message.role === 'user' ? 'ml-auto bg-brand-soft' : 'bg-surface-2'}`}>
          <p className="whitespace-pre-wrap text-body text-ink [overflow-wrap:anywhere]">{message.text}</p>
          {message.draftText !== undefined ? <div className="mt-3">
            <label htmlFor={`darwin-draft-${message.id}`} className="mb-1 block text-caption font-semibold text-ink-3">Rascunho editável</label>
            <textarea id={`darwin-draft-${message.id}`} value={message.draftText} onChange={(event) => setMessages((current) => current.map((item) => item.id === message.id ? { ...item, draftText: event.target.value.slice(0, 1200) } : item))} maxLength={1200} rows={5} className={`${fieldClass} resize-y !bg-surface-1 py-2`} />
            <Button variant="quiet" className="mt-2" onClick={() => void copyDraft(message)}><CopyIcon size={16} aria-hidden="true" />{copiedDraftId === message.id ? 'Copiado' : 'Copiar rascunho'}</Button>
          </div> : null}
          {message.sources ? <SourceNote sources={message.sources} /> : null}
        </article>)}
        {loading ? <Spinner label="Consultando pesquisa e relatório…" /> : null}
        {error ? <p role="alert" className="rounded-card bg-danger/10 px-3.5 py-3 text-body text-danger">{error}</p> : null}
      </div>

      <form onSubmit={handleSubmit} className="border-t border-line p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))]">
        <label htmlFor="agent-chat-input" className="sr-only">Sua pergunta para o agente</label>
        <div className="flex items-center gap-2">
          <input ref={inputRef} id="agent-chat-input" value={draft} onChange={(event) => setDraft(event.target.value.slice(0, 500))} maxLength={500} autoComplete="off" placeholder="Pergunte ao Darwin…" className={fieldClass} />
          <button type="submit" disabled={loading || draft.trim().length < 2} aria-label="Enviar pergunta" className="flex size-tap shrink-0 items-center justify-center rounded-control bg-brand text-on-brand hover:bg-brand-hover disabled:opacity-45"><PaperPlaneTiltIcon size={18} weight="fill" aria-hidden="true" /></button>
        </div>
        <p className="mt-2 px-1 text-caption text-ink-3">Rascunhos são revisáveis e não são enviados automaticamente.</p>
      </form>
    </section>
  </dialog>;
}

function SourceNote({ sources }: { sources: ChatSources }) {
  const date = (value: string | null) => value
    ? new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', timeZone: 'America/Sao_Paulo' }).format(new Date(value))
    : null;
  const time = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' }).format(new Date(sources.preparedAt));
  const reportRange = sources.reportAvailable && sources.reportFrom && sources.reportTo
    ? `relatório do funil ${date(sources.reportFrom)}–${date(new Date(new Date(sources.reportTo).getTime() - 1).toISOString())}`
    : 'relatório indisponível';
  const research = !sources.researchAvailable
    ? `status da pesquisa indisponível em ${date(`${sources.researchDate}T12:00:00-03:00`)}`
    : sources.researchStatus
      ? `pesquisa de ${date(`${sources.researchDate}T12:00:00-03:00`)} · ${sources.researchCandidates} empresas`
      : `sem pesquisa em ${date(`${sources.researchDate}T12:00:00-03:00`)} · prevista às ${sources.scheduledTime}`;
  return <p className="mt-3 border-t border-line pt-2 text-caption text-ink-3">Dados: {sources.lead ? `cadastro de ${sources.lead.name} · etapa ${leadStageLabel(sources.lead.stage)}` : research} · {reportRange} · consultado às {time} · {sources.engine === 'GEMINI' ? 'Gemini (faixa gratuita)' : sources.localReason === 'ERROR' ? 'resposta local (IA indisponível agora)' : sources.localReason === 'DISABLED' ? 'resposta local (IA desativada)' : sources.localReason === 'QUOTA' ? 'resposta local (limite de hoje atingido)' : 'resposta do sistema'}</p>;
}

function leadStageLabel(stage: string) {
  const labels: Record<string, string> = {
    NEW: 'Nova', CONTACTED: 'Abordado', IN_CONVERSATION: 'Em conversa', QUALIFIED: 'Qualificado',
    PROPOSAL: 'Proposta enviada', MEETING: 'Reunião', INTEREST: 'Com interesse', FOLLOW_UP: 'Follow-up',
    WON: 'Ganho', NO_RESPONSE: 'Sem resposta', DISCARDED: 'Descartado'
  };
  return labels[stage] ?? stage;
}
