'use client';

import { plural } from '@/lib/labels';
import Link from 'next/link';
import { useCallback, useEffect, useState } from 'react';
import { Button, Card, Spinner } from './ui';

type Suggestion = {
  leadId: string;
  leadName: string;
  stage: string;
  kind: string;
  title: string;
  reason: string;
  suggestedTaskType: string;
  suggestedPriority: string;
};

type QueuePayload = {
  preparedAt: string;
  summary: {
    research: { status: string; candidates: number };
    identityPending: number;
    overdueFollowUps: number;
    actionableSuggestions: number;
  };
  suggestions: Suggestion[];
};

const researchStatus: Record<string, string> = {
  NOT_RUN: 'Ainda não executada', QUEUED: 'Na fila', RUNNING: 'Em andamento',
  COMPLETED: 'Concluída', FAILED: 'Com erro', CANCELLED: 'Cancelada'
};

const taskTypeLabels: Record<string, string> = {
  WHATSAPP: 'WhatsApp', PHONE: 'ligação', EMAIL: 'contato digital', OTHER: 'tarefa'
};

export function AgentNextActions() {
  const [payload, setPayload] = useState<QueuePayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [busyLeadId, setBusyLeadId] = useState<string | null>(null);
  const [notice, setNotice] = useState('');
  const [showAll, setShowAll] = useState(false);

  const refresh = useCallback(async (quiet = false) => {
    if (quiet) setRefreshing(true); else setLoading(true);
    try {
      const response = await fetch('/api/agents/next-actions', { cache: 'no-store' });
      const data = await response.json() as QueuePayload & { error?: string };
      if (!response.ok) throw new Error(data.error || 'Não foi possível atualizar as sugestões.');
      setPayload(data);
      if (!quiet) setNotice('');
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Não foi possível carregar as sugestões.');
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  async function createTask(suggestion: Suggestion) {
    setBusyLeadId(suggestion.leadId);
    setNotice('');
    try {
      const response = await fetch('/api/agents/next-actions', {
        method: 'POST', headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ leadId: suggestion.leadId })
      });
      const data = await response.json() as { error?: string };
      if (!response.ok) throw new Error(data.error || 'Não foi possível criar a tarefa.');
      setNotice(`Tarefa “${suggestion.title}” adicionada à fila do funil.`);
      await refresh(true);
    } catch (error) {
      setNotice(error instanceof Error ? error.message : 'Não foi possível criar a tarefa.');
      await refresh(true);
    } finally {
      setBusyLeadId(null);
    }
  }

  function openContextualDraft(leadId: string, leadName: string) {
    window.dispatchEvent(new CustomEvent('darwin:open-chat', { detail: { leadId, leadName } }));
  }

  const summary = payload?.summary;
  return <section aria-labelledby="darwin-next-actions-title">
    <div className="flex items-center justify-between gap-3 pl-4 pb-1">
      <h2 id="darwin-next-actions-title" className="text-caption font-semibold text-ink-3">Próximas ações no funil</h2>
      <Button variant="quiet" onClick={() => void refresh(true)} disabled={loading || refreshing} aria-label="Atualizar fila de próximas ações">{refreshing ? 'Atualizando…' : 'Atualizar'}</Button>
    </div>

    {notice && <p role="status" className="mb-2 rounded-card bg-surface-1 px-4 py-3 text-body text-ink">{notice}</p>}
    {loading ? <Card className="p-4"><Spinner label="Analisando o funil…" /></Card> : payload?.suggestions.length ? <>
      <ul className="divide-y divide-line rounded-card bg-surface-1">
        {payload.suggestions.slice(0, showAll ? payload.suggestions.length : 3).map((suggestion) => <li key={suggestion.leadId} className="px-4 py-3">
          <Link href={`/crm?lead=${encodeURIComponent(suggestion.leadId)}`} className="flex min-h-tap max-w-full items-center text-headline font-semibold text-ink [overflow-wrap:anywhere] hover:text-brand-ink md:min-h-9">{suggestion.leadName}</Link>
          <p className="text-caption font-semibold text-ink-3">{suggestion.stage} · {suggestion.title}</p>
          <p className="text-body text-ink-2">{suggestion.reason}</p>
          <div className="mt-2 flex flex-wrap gap-2">
            <Button onClick={() => void createTask(suggestion)} disabled={busyLeadId !== null}>{busyLeadId === suggestion.leadId ? 'Criando…' : `Criar tarefa · ${taskTypeLabels[suggestion.suggestedTaskType] ?? 'Ação'}`}</Button>
            <Button variant="quiet" onClick={() => openContextualDraft(suggestion.leadId, suggestion.leadName)}>Rascunhar abordagem</Button>
          </div>
        </li>)}
      </ul>
      {payload.suggestions.length > 3 ? <Button variant="quiet" className="mt-1" onClick={() => setShowAll((current) => !current)} aria-expanded={showAll}>{showAll ? 'Ver menos' : `Ver mais ações (${payload.suggestions.length - 3})`}</Button> : null}
    </> : <Card className="p-4"><p className="text-body text-ink-3">Nenhuma oportunidade precisa de ação agora. A fila se atualiza com as mudanças do funil.</p></Card>}
    {summary ? <p aria-label="Resumo de hoje" className="px-4 pt-2 text-caption text-ink-3">
      Pesquisa: {(researchStatus[summary.research.status] ?? summary.research.status).toLocaleLowerCase('pt-BR')}, {plural(summary.research.candidates, 'empresa', 'empresas')} · identidade pendente: {summary.identityPending} · retornos vencidos: {summary.overdueFollowUps} · sugestões: {summary.actionableSuggestions}
    </p> : null}
  </section>;
}
