'use client';

import { FormEvent, useEffect, useRef, useState } from 'react';
import { ChatCircleDotsIcon, CircleNotchIcon, CopyIcon, PaperPlaneTiltIcon, XIcon } from '@phosphor-icons/react';
import { motion } from 'motion/react';
import { DarwinAvatar } from './darwin-avatar';
import { DarwinCompanion } from './darwin-companion';
import { useDarwinPresence } from './darwin-presence';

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
  localReason?: 'DISABLED' | 'ERROR';
  lead: { id: string; name: string; category: string | null; stage: string; hasWebsite: boolean; hasInstagram: boolean; hasWhatsapp: boolean } | null;
};

type Message = { id: string; role: 'user' | 'assistant'; text: string; draftText?: string; sources?: ChatSources };

const quickQuestions = [
  'A pesquisa de hoje já rodou?',
  'Resume nosso relatório semanal.',
  'O que merece atenção no CRM?',
  'Me dê uma dica de abordagem.'
];

/**
 * `compact` is for screens on the new design: no floating 3D, so nothing gets covered.
 * The phone layout then opens the chat from its header (`atelier:open-darwin`).
 */
export function AgentChat({ compact = false }: { compact?: boolean }) {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<Message[]>([]);
  const [draft, setDraft] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const [selectedLead, setSelectedLead] = useState<{ id: string; name: string } | null>(null);
  const [copiedDraftId, setCopiedDraftId] = useState<string | null>(null);
  const { mode: campaignMode } = useDarwinPresence();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const titleRef = useRef<HTMLHeadingElement>(null);
  const inputRef = useRef<HTMLInputElement>(null);
  const messagesRef = useRef<HTMLDivElement>(null);
  const requestRef = useRef<AbortController | null>(null);
  const sessionRef = useRef(0);
  const companionMode = error ? 'attention' : loading ? 'thinking' : campaignMode;
  const companionStatus = companionMode === 'working' ? 'Pesquisando…'
    : companionMode === 'queued' ? 'Pesquisa na fila'
      : companionMode === 'thinking' ? 'Pensando…'
    : companionMode === 'attention' ? 'Preciso da sua atenção'
      : companionMode === 'complete' ? 'Pesquisa concluída' : 'Pronto para ajudar';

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
      else titleRef.current?.focus();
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
    const openPlain = () => setOpen(true);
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

  return <>
    {compact ? <button
      type="button"
      onClick={() => setOpen(true)}
      aria-label={`Abrir conversa com Darwin. ${companionStatus}`}
      aria-haspopup="dialog"
      aria-expanded={open}
      aria-controls="agent-chat-dialog"
      className="material-bar fixed bottom-6 right-6 z-40 hidden size-12 items-center justify-center rounded-full border border-line text-brand-ink shadow-float md:flex"
    >
      <DarwinAvatar size={26} />
      {companionMode !== 'idle' ? <span aria-hidden="true" className={`absolute right-1 top-1 size-2.5 rounded-full ${companionMode === 'attention' ? 'bg-warning' : 'bg-brand'}`} /> : null}
    </button> : <motion.button
      type="button"
      onClick={() => setOpen(true)}
      aria-label={`Abrir conversa com Darwin. ${companionStatus}`}
      aria-haspopup="dialog"
      aria-expanded={open}
      aria-controls="agent-chat-dialog"
      className="fixed bottom-[calc(env(safe-area-inset-bottom)+6rem)] right-[calc(env(safe-area-inset-right)+1rem)] z-40 flex flex-col items-center gap-2 rounded-2xl p-1 focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[var(--atelier-green)] sm:right-6 md:bottom-6"
    >
      <span className={`inline-flex min-h-8 max-w-[calc(100vw-2rem)] items-center gap-2 rounded-full border bg-[#18201c]/95 px-3 text-xs font-medium text-white shadow-lg backdrop-blur-sm ${companionMode === 'attention' ? 'border-amber-300/35' : companionMode === 'complete' ? 'border-[var(--atelier-green)]/40' : 'border-white/15'}`}>
        <span aria-hidden="true" className={`size-2 shrink-0 rounded-full ${companionMode === 'attention' ? 'bg-amber-300' : companionMode === 'working' ? 'animate-pulse bg-[var(--atelier-green)] motion-reduce:animate-none' : 'bg-[var(--atelier-green)]'}`} />
        <span className="truncate">{companionStatus}</span>
      </span>
      <span
        className="relative block size-[68px] transition-transform duration-200 hover:scale-105 motion-reduce:transition-none sm:size-[88px]"
      >
        <DarwinCompanion mode={companionMode} size={88} fill active={!open} />
        <span aria-hidden="true" className="absolute bottom-1 right-1 flex size-6 items-center justify-center rounded-full border border-[var(--atelier-green)]/35 bg-[#18201c] text-[var(--atelier-green)] shadow-md sm:bottom-1.5 sm:right-1.5 sm:size-7">
          <ChatCircleDotsIcon size={14} weight="fill" className="sm:size-4" />
        </span>
      </span>
    </motion.button>}

    <dialog
      ref={dialogRef}
      id="agent-chat-dialog"
      data-theme-legacy
      aria-labelledby="agent-chat-title"
      onCancel={(event) => { event.preventDefault(); closeChat(); }}
      onClose={() => { if (open) closeChat(); }}
      onMouseDown={(event) => { if (event.target === event.currentTarget) closeChat(); }}
      className="m-0 fixed inset-0 h-dvh max-h-dvh w-full max-w-none border-0 bg-transparent p-0 text-white backdrop:bg-black/65 backdrop:backdrop-blur-[2px] sm:inset-y-0 sm:left-auto sm:right-0 sm:w-[min(100%,28rem)]"
    >
      <section className="flex h-full min-h-0 flex-col border-t border-white/10 bg-[#111719] shadow-[-18px_0_60px_rgba(0,0,0,0.32)] sm:border-l sm:border-t-0">
        <header className="flex items-start justify-between gap-3 border-b border-white/10 px-4 py-4 sm:px-5">
          <div className="flex min-w-0 items-start gap-3">
            <DarwinCompanion mode={error ? 'attention' : loading ? 'thinking' : campaignMode} size={56} className="mt-0.5" active={open} />
            <div className="min-w-0">
              <h2 ref={titleRef} tabIndex={-1} id="agent-chat-title" className="font-semibold outline-none">Darwin</h2>
              <p className="mt-1 text-xs leading-5 text-white/45">Pesquisa · CRM · metas</p>
            </div>
          </div>
          <div className="flex shrink-0 items-center gap-1">
            {messages.length ? <button type="button" onClick={() => { cancelPendingRequest(); setMessages([]); setSelectedLead(null); setError(''); }} className="min-h-11 rounded-lg px-2 text-xs text-white/50 hover:text-white focus-visible:outline-2 focus-visible:outline-[var(--atelier-green)]">Limpar</button> : null}
            <button type="button" onClick={closeChat} aria-label="Fechar conversa" className="flex size-11 items-center justify-center rounded-lg border border-white/10 text-white/65 hover:text-white focus-visible:outline-2 focus-visible:outline-[var(--atelier-green)]"><XIcon size={18} /></button>
          </div>
        </header>

        <div ref={messagesRef} role="log" aria-label="Conversa com Darwin" aria-live="polite" aria-relevant="additions" className="min-h-0 flex-1 space-y-4 overflow-y-auto overscroll-contain px-4 py-4 sm:px-5">
          <div className="max-w-[92%] rounded-2xl rounded-tl-md border border-white/[0.08] bg-white/[0.035] p-3.5">
            <p className="text-sm leading-6 text-white/80">{selectedLead ? `${selectedLead.name} está em contexto. Posso resumir ou preparar uma abordagem.` : 'Pergunte sobre a pesquisa, o CRM ou suas metas. Também posso sugerir uma abordagem.'}</p>
          </div>
          {selectedLead ? <div className="flex items-center justify-between gap-2 rounded-lg border border-[var(--atelier-green)]/20 bg-[var(--atelier-green)]/[0.04] px-3 py-2 text-xs">
            <span className="truncate text-white/70">Empresa: <strong className="text-white">{selectedLead.name}</strong></span>
            <button type="button" onClick={() => { cancelPendingRequest(); setMessages([]); setSelectedLead(null); setError(''); }} className="min-h-11 shrink-0 rounded-md px-2 text-white/55 hover:text-white focus-visible:outline-2 focus-visible:outline-[var(--atelier-green)]">Remover contexto</button>
          </div> : null}
          {!messages.length ? <div className="grid gap-2 pt-1">
            <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-white/35">Perguntas rápidas</p>
            {(selectedLead ? ['O que sabemos desta empresa?', 'Preparar rascunho de abordagem', 'Qual próximo passo você sugere?'] : quickQuestions).map((question) => <button key={question} type="button" onClick={() => void sendMessage(question)} disabled={loading} className="min-h-11 rounded-lg border border-white/[0.08] px-3 text-left text-xs text-white/70 transition-colors hover:border-[var(--atelier-green)]/35 hover:text-white focus-visible:outline-2 focus-visible:outline-[var(--atelier-green)] disabled:opacity-50 motion-reduce:transition-none">{question}</button>)}
          </div> : null}
          {messages.map((message) => <article key={message.id} className={`max-w-[94%] rounded-2xl p-3.5 ${message.role === 'user' ? 'ml-auto rounded-tr-md bg-[var(--atelier-green)]/10 text-white' : 'rounded-tl-md border border-white/[0.08] bg-white/[0.035] text-white/80'}`}>
            <p className="whitespace-pre-wrap text-sm leading-6">{message.text}</p>
            {message.draftText !== undefined ? <div className="mt-3">
              <label htmlFor={`darwin-draft-${message.id}`} className="mb-1 block text-xs font-medium text-white/55">Rascunho editável</label>
              <textarea id={`darwin-draft-${message.id}`} value={message.draftText} onChange={(event) => setMessages((current) => current.map((item) => item.id === message.id ? { ...item, draftText: event.target.value.slice(0, 1200) } : item))} maxLength={1200} rows={5} className="w-full resize-y rounded-lg border border-white/10 bg-[#171e22] p-3 text-sm leading-6 text-white outline-none focus:border-[var(--atelier-green)]/55" />
              <button type="button" onClick={() => void copyDraft(message)} className="mt-2 inline-flex min-h-11 items-center gap-2 rounded-lg border border-[var(--atelier-green)]/35 px-3 text-xs font-medium text-[var(--atelier-green)] hover:bg-[var(--atelier-green)]/[0.06] focus-visible:outline-2 focus-visible:outline-[var(--atelier-green)]"><CopyIcon size={15} />{copiedDraftId === message.id ? 'Copiado' : 'Copiar rascunho'}</button>
            </div> : null}
            {message.sources ? <SourceNote sources={message.sources} /> : null}
          </article>)}
          {loading ? <div role="status" className="flex max-w-[85%] items-center gap-2 rounded-xl border border-white/[0.08] bg-white/[0.035] px-3.5 py-3 text-xs text-white/55"><CircleNotchIcon size={15} className="animate-spin text-[var(--atelier-green)] motion-reduce:animate-none" /> Consultando pesquisa e relatório…</div> : null}
          {error ? <p role="alert" className="rounded-lg border border-red-300/25 bg-[#281a1e] p-3 text-xs leading-5 text-red-100">{error}</p> : null}
        </div>

        <form onSubmit={handleSubmit} className="border-t border-white/10 bg-[#111719] p-3 pb-[max(0.75rem,env(safe-area-inset-bottom))] sm:p-4">
          <label htmlFor="agent-chat-input" className="sr-only">Sua pergunta para o agente</label>
          <div className="flex items-end gap-2 rounded-xl border border-white/12 bg-[#171e22] p-2 focus-within:border-[var(--atelier-green)]/55">
            <input
              ref={inputRef}
              id="agent-chat-input"
              value={draft}
              onChange={(event) => setDraft(event.target.value.slice(0, 500))}
              maxLength={500}
              autoComplete="off"
              placeholder="Pergunte sobre a pesquisa ou o CRM…"
              className="min-h-10 min-w-0 flex-1 bg-transparent px-2 text-base text-white outline-none placeholder:text-white/35 sm:text-sm"
            />
            <button type="submit" disabled={loading || draft.trim().length < 2} aria-label="Enviar pergunta" className="flex size-11 shrink-0 items-center justify-center rounded-lg bg-[var(--atelier-green)] text-[#101507] transition-colors hover:bg-[var(--atelier-green-hover)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--atelier-green)] disabled:cursor-not-allowed disabled:opacity-40 motion-reduce:transition-none">
              {loading ? <CircleNotchIcon size={18} className="animate-spin motion-reduce:animate-none" /> : <PaperPlaneTiltIcon size={18} weight="fill" />}
            </button>
          </div>
          <p className="mt-2 px-1 text-xs text-white/50">Rascunhos são revisáveis e não são enviados automaticamente.</p>
        </form>
      </section>
    </dialog>
  </>;
}

function SourceNote({ sources }: { sources: ChatSources }) {
  const date = (value: string | null) => value
    ? new Intl.DateTimeFormat('pt-BR', { day: '2-digit', month: '2-digit', timeZone: 'America/Sao_Paulo' }).format(new Date(value))
    : null;
  const time = new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' }).format(new Date(sources.preparedAt));
  const reportRange = sources.reportAvailable && sources.reportFrom && sources.reportTo
    ? `relatório CRM ${date(sources.reportFrom)}–${date(new Date(new Date(sources.reportTo).getTime() - 1).toISOString())}`
    : 'relatório indisponível';
  const research = !sources.researchAvailable
    ? `status da pesquisa indisponível em ${date(`${sources.researchDate}T12:00:00-03:00`)}`
    : sources.researchStatus
      ? `pesquisa Overture ${date(`${sources.researchDate}T12:00:00-03:00`)} · ${sources.researchCandidates} candidatas`
      : `pesquisa Overture sem registro em ${date(`${sources.researchDate}T12:00:00-03:00`)} · prevista às ${sources.scheduledTime}`;
  return <p className="mt-3 border-t border-white/[0.07] pt-2 text-xs leading-4 text-white/50">Dados: {sources.lead ? `cadastro de ${sources.lead.name} · etapa ${leadStageLabel(sources.lead.stage)}` : research} · {reportRange} · consultado às {time} · {sources.engine === 'GEMINI' ? 'Gemini (faixa gratuita)' : sources.localReason === 'ERROR' ? 'resposta local (IA indisponível agora)' : sources.localReason === 'DISABLED' ? 'resposta local (IA desativada)' : 'resposta do sistema'}</p>;
}

function leadStageLabel(stage: string) {
  const labels: Record<string, string> = {
    NEW: 'Nova', CONTACTED: 'Abordado', IN_CONVERSATION: 'Em conversa', QUALIFIED: 'Qualificado',
    PROPOSAL: 'Proposta enviada', MEETING: 'Reunião', INTEREST: 'Com interesse', FOLLOW_UP: 'Follow-up',
    WON: 'Ganho', NO_RESPONSE: 'Sem resposta', DISCARDED: 'Descartado'
  };
  return labels[stage] ?? stage;
}
