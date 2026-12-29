'use client';

import { useCallback, useEffect, useState } from 'react';
import { CircleNotchIcon, PauseIcon, PlayIcon, StopIcon } from '@phosphor-icons/react';
import { Button } from './ui';

type Enrollment = { id: string; status: string; attempt: number; nextDueAt: string; pauseReason: string | null; policyVersion: string };
const statusLabels: Record<string, string> = { ACTIVE: 'Agendada', WAITING_HUMAN: 'Aguardando ação humana', PAUSED: 'Pausada', COMPLETED: 'Concluída', CANCELLED: 'Encerrada' };

export function LeadCadencePanel({ leadId }: { leadId: string }) {
  const [enrollment, setEnrollment] = useState<Enrollment | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const load = useCallback(async () => {
    try {
      const response = await fetch(`/api/leads/${encodeURIComponent(leadId)}/cadence`, { cache: 'no-store' });
      if (response.ok) setEnrollment((await response.json() as { enrollment: Enrollment | null }).enrollment);
    } catch { setNotice('Não foi possível carregar a cadência.'); }
  }, [leadId]);
  useEffect(() => { void load(); }, [load]);

  async function act(action: 'START' | 'PAUSE' | 'RESUME' | 'CANCEL') {
    setBusy(true); setNotice('');
    try {
      const response = await fetch(`/api/leads/${encodeURIComponent(leadId)}/cadence`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ action }) });
      const data = await response.json() as { enrollment?: Enrollment; error?: string };
      if (!response.ok) throw new Error(data.error ?? 'Não foi possível atualizar a cadência.');
      setEnrollment(data.enrollment ?? null);
      setNotice(action === 'START' || action === 'RESUME' ? 'Cadência ativada. Ela criará apenas tarefas para revisão da equipe; não envia mensagens.' : action === 'PAUSE' ? 'Cadência pausada.' : 'Cadência encerrada.');
    } catch (error) { setNotice(error instanceof Error ? error.message : 'Falha ao atualizar.'); }
    finally { setBusy(false); }
  }

  return <section className="grid min-w-0 gap-3 rounded-card bg-surface-1 p-4">
    <div><h3 className="text-body font-semibold text-ink">Cadência assistida de follow-up</h3><p className="mt-1 text-body text-ink-3">Após sua ativação, cria uma tarefa em 2 dias úteis e, se você concluir a primeira ação, uma segunda 3 dias úteis depois. Nenhuma mensagem é enviada automaticamente.</p></div>
    {enrollment && <div className="border-t border-line pt-3"><p className="text-body font-semibold text-ink">{statusLabels[enrollment.status] ?? enrollment.status} · {enrollment.attempt}/2 ações</p>{enrollment.status === 'ACTIVE' && <p className="mt-1 text-caption text-ink-3">Próxima tarefa: {new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', dateStyle: 'medium', timeStyle: 'short' }).format(new Date(enrollment.nextDueAt))}</p>}{enrollment.pauseReason && <p className="mt-1 text-caption text-warning">{enrollment.pauseReason}</p>}</div>}
    {notice && <p role="status" className="text-body text-ink-2">{notice}</p>}
    <div className="flex flex-wrap gap-2">
      {(!enrollment || ['COMPLETED', 'CANCELLED'].includes(enrollment.status)) && <Button variant="primary" disabled={busy} onClick={() => void act('START')}>{busy ? <CircleNotchIcon aria-hidden="true" className="animate-spin motion-reduce:animate-none" size={16} /> : <PlayIcon aria-hidden="true" size={16} />} Ativar cadência</Button>}
      {enrollment?.status === 'PAUSED' && <Button variant="primary" disabled={busy} onClick={() => void act('RESUME')}><PlayIcon aria-hidden="true" size={16} /> Retomar</Button>}
      {enrollment && ['ACTIVE', 'WAITING_HUMAN'].includes(enrollment.status) && <Button disabled={busy} onClick={() => void act('PAUSE')}><PauseIcon aria-hidden="true" size={16} /> Pausar</Button>}
      {enrollment && !['COMPLETED', 'CANCELLED'].includes(enrollment.status) && <Button disabled={busy} onClick={() => void act('CANCEL')}><StopIcon aria-hidden="true" size={16} /> Encerrar</Button>}
    </div>
  </section>;
}
