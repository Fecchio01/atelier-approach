'use client';

import { useState } from 'react';
import Link from 'next/link';
import { plural } from '@/lib/labels';
import { getNextRunLabel } from '@/lib/research/autonomous';
import { Button, buttonClass, Group, Row } from './ui';

/** The routine, in the background of the list: what it is set to and the switch that stops it. */
export function AgentAutomationControl({ initiallyPaused, enabled, time, dailyLimit, niches, lastRun, activeCadences, waitingTasks, manages }: {
  initiallyPaused: boolean;
  enabled: boolean;
  time: string;
  dailyLimit: number;
  niches: string[];
  lastRun: string | null;
  activeCadences: number;
  waitingTasks: number;
  manages: boolean;
}) {
  const [paused, setPaused] = useState(initiallyPaused);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  async function toggle() {
    setBusy(true); setNotice('');
    try {
      const response = await fetch('/api/agents/settings', { method: 'PATCH', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ paused: !paused }) });
      const data = await response.json() as { error?: string; settings?: { paused: boolean } };
      if (!response.ok || !data.settings) throw new Error(data.error ?? 'Não foi possível atualizar a pausa.');
      setPaused(data.settings.paused); setNotice(data.settings.paused ? 'Automações pausadas. Tarefas já criadas continuam na fila.' : 'Automações retomadas. Nada é enviado para fora sem provedor configurado.');
    } catch (error) { setNotice(error instanceof Error ? error.message : 'Não foi possível atualizar a pausa.'); }
    finally { setBusy(false); }
  }
  const facts = [
    ['Pesquisa diária', enabled ? `Ligada, às ${time} (Brasília)` : 'Desligada'],
    ...(enabled && !paused ? [['Próxima janela', `${getNextRunLabel(time)} (Brasília), em qualquer minuto da hora`]] : []),
    ['Empresas por dia', `Até ${dailyLimit}`],
    ['Nichos', niches.length ? niches.join(', ') : 'Rodízio automático'],
    ['Última pesquisa de hoje', lastRun ? new Intl.DateTimeFormat('pt-BR', { hour: '2-digit', minute: '2-digit', timeZone: 'America/Sao_Paulo' }).format(new Date(lastRun)) : 'Ainda não houve']
  ];
  return <Group title="Rotina" footer={notice ? <span role="status">{notice}</span> : manages ? 'Vale para toda a equipe.' : 'Só o dono ou um gestor muda a rotina.'}>
    {facts.map(([label, value]) => <Row key={label} className="flex-wrap justify-between"><span className="text-body text-ink-3">{label}</span><span className="min-w-0 text-body text-ink [overflow-wrap:anywhere]">{value}</span></Row>)}
    <Row className="flex-wrap justify-between">
      <span className="text-body text-ink">Automações {paused ? 'pausadas' : 'ativas'}<span className="block text-caption text-ink-3">{plural(activeCadences, 'cadência', 'cadências')} · {plural(waitingTasks, 'tarefa', 'tarefas')} na fila</span></span>
      {manages ? <Button disabled={busy} onClick={() => void toggle()}>{paused ? 'Retomar automações' : 'Pausar automações'}</Button> : null}
    </Row>
    {manages ? <Row><Link href="/configuracoes?aba=automacao" className={buttonClass('quiet', '-ml-4')}>Mudar nichos e horário</Link></Row> : null}
  </Group>;
}
