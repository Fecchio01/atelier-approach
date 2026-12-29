'use client';

import { useState } from 'react';
import { CircleNotchIcon, PlusIcon, XIcon } from '@phosphor-icons/react';
import { AUTONOMOUS_PROSPECTING_NICHE_SUGGESTIONS } from '@/lib/research/autonomous';
import { DarwinAvatar } from './darwin-avatar';
import { Button, Field, Group, Row, Select } from './ui';

export function AutonomousProspectingSettings({ initialEnabled, initialDailyLimit, initialTime, initialNiches }: { initialEnabled: boolean; initialDailyLimit: number; initialTime: string; initialNiches: string[] }) {
  const [enabled, setEnabled] = useState(initialEnabled);
  const [dailyLimit, setDailyLimit] = useState(initialDailyLimit);
  const [time, setTime] = useState(initialTime);
  const [customNicheMode, setCustomNicheMode] = useState(initialNiches.length > 0);
  const [niches, setNiches] = useState(initialNiches);
  const [nicheDraft, setNicheDraft] = useState('');
  const [nicheFeedback, setNicheFeedback] = useState('');
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState('');
  const [error, setError] = useState('');

  function addNiche(value = nicheDraft) {
    const niche = value.trim().replace(/\s+/g, ' ');
    if (niche.length < 2 || niche.length > 80) {
      setNicheFeedback('O nicho precisa ter entre 2 e 80 caracteres.');
      return;
    }
    if (niches.some((existing) => normalizeNiche(existing) === normalizeNiche(niche))) {
      setNicheFeedback('Esse nicho já está na lista. A comparação ignora acentos e diferenças entre maiúsculas e minúsculas.');
      return;
    }
    if (niches.length >= 10) {
      setNicheFeedback('Você já adicionou o limite de 10 nichos.');
      return;
    }
    setNiches((current) => [...current, niche]);
    setNicheDraft('');
    setCustomNicheMode(true);
    setNicheFeedback('');
    setError('');
  }

  async function save() {
    setBusy(true); setNotice(''); setError('');
    if (customNicheMode && niches.length === 0) {
      setError('Adicione ao menos um nicho ou escolha a rotação automática.');
      setBusy(false);
      return;
    }
    try {
      const response = await fetch('/api/agents/settings', {
        method: 'PATCH',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify({ prospectingEnabled: enabled, prospectingDailyLimit: dailyLimit, prospectingTime: time, prospectingNiches: customNicheMode ? niches : [] })
      });
      const data = await response.json() as { error?: string; settings?: { prospectingEnabled: boolean; prospectingDailyLimit: number; prospectingTime: string; prospectingNiches: string[] } };
      if (!response.ok || !data.settings) throw new Error(data.error ?? 'Não foi possível salvar a automação.');
      setEnabled(data.settings.prospectingEnabled);
      setDailyLimit(data.settings.prospectingDailyLimit);
      setTime(data.settings.prospectingTime);
      setNiches(data.settings.prospectingNiches);
      setCustomNicheMode(data.settings.prospectingNiches.length > 0);
      setNotice('Configurações salvas para toda a equipe.');
    } catch (saveError) { setError(saveError instanceof Error ? saveError.message : 'Falha ao salvar.'); }
    finally { setBusy(false); }
  }

  const radio = (checked: boolean, custom: boolean, title: string, description: string) => <Row>
    <label className="flex min-h-tap flex-1 cursor-pointer items-center gap-3">
      <input type="radio" name="niche-mode" checked={checked} onChange={() => { setCustomNicheMode(custom); setError(''); }} className="size-5 shrink-0 accent-brand" />
      <span><span className="block text-body text-ink">{title}</span><span className="block text-caption text-ink-3">{description}</span></span>
    </label>
  </Row>;

  return <div className="space-y-section">
    <div className="flex items-start gap-3 px-1">
      <span className="flex size-11 shrink-0 items-center justify-center rounded-card bg-brand-soft text-brand-ink"><DarwinAvatar size={27} /></span>
      <p className="text-body text-ink-3">Defina quando e em quais segmentos o Darwin deve pesquisar. Ele analisa as candidatas todos os dias, sem você iniciar uma campanha nem escolher uma região.</p>
    </div>

    <Group title="Pesquisa diária de empresas" footer={<>
      <p>Próxima janela prevista: {getNextRunLabel(time)}. Horário compartilhado com toda a equipe, em Brasília.</p>
      <p className="mt-1">Na faixa gratuita, a Vercel pode executar em qualquer momento dentro da hora escolhida (variação de até 59 minutos). Se alterar o horário depois que a janela de hoje passar, a mudança vale a partir de amanhã.</p>
    </>}>
      <Row>
        <label className="flex min-h-tap flex-1 cursor-pointer items-center justify-between gap-4">
          <span><span className="block text-body text-ink">Executar pesquisa diária</span><span className="block text-caption text-ink-3">Vale para toda a equipe</span></span>
          <input type="checkbox" checked={enabled} onChange={(event) => setEnabled(event.target.checked)} className="size-5 shrink-0 accent-brand" />
        </label>
      </Row>
      <Row>
        <Select label="Máximo de candidatas por dia" value={dailyLimit} onChange={(event) => setDailyLimit(Number(event.target.value))} className="flex-1">
          {[5, 10, 15, 20].map((limit) => <option key={limit} value={limit}>{limit} empresas</option>)}
        </Select>
      </Row>
      <Row><Field label="Horário diário (Brasília)" type="time" step={3600} value={time} onChange={(event) => setTime(event.target.value)} className="flex-1" /></Row>
    </Group>

    <fieldset className="min-w-0 space-y-4">
      <legend className="sr-only">Nichos da pesquisa</legend>
      <Group title="Nichos da pesquisa" footer="O nicho segue o modo escolhido e as cidades continuam em rotação pelo Brasil. A análise usa dados e evidências da pesquisa sem chamadas a modelos pagos. Não contata empresas nem altera o funil.">
        {radio(!customNicheMode, false, 'Sorteio automático', 'O Darwin sorteia entre os nichos disponíveis.')}
        {radio(customNicheMode, true, 'Escolher meus nichos', 'Selecione um ou vários; ele alterna um por dia.')}
        {customNicheMode ? <>
          <Row className="flex-col !items-stretch sm:flex-row sm:!items-end">
            <Field label="Adicionar nicho (até 10)" value={nicheDraft} maxLength={80} onChange={(event) => setNicheDraft(event.target.value)} onKeyDown={(event) => { if (event.key === 'Enter') { event.preventDefault(); addNiche(); } }} placeholder="Ex.: estúdios de pilates" className="sm:flex-1" />
            <Button onClick={() => addNiche()} disabled={nicheDraft.trim().length < 2 || niches.length >= 10}><PlusIcon size={16} aria-hidden="true" />Adicionar</Button>
          </Row>
          <Row className="flex-col !items-stretch">
            {nicheFeedback ? <p role="status" className="text-body text-warning">{nicheFeedback}</p> : null}
            {niches.length ? <ul aria-label="Nichos escolhidos" className="flex flex-wrap gap-2">{niches.map((niche) => <li key={normalizeNiche(niche)} className="inline-flex min-h-tap min-w-0 items-center gap-1 rounded-full bg-brand-soft pl-4 text-body text-ink">
              <span className="min-w-0 [overflow-wrap:anywhere]">{niche}</span><button type="button" onClick={() => setNiches((current) => current.filter((item) => normalizeNiche(item) !== normalizeNiche(niche)))} aria-label={`Remover nicho ${niche}`} className="grid size-tap shrink-0 place-items-center rounded-full text-ink-3 hover:bg-surface-3 hover:text-ink"><XIcon size={15} aria-hidden="true" /></button>
            </li>)}</ul> : <p className="text-body text-ink-3">Adicione pelo menos um nicho para a rotação personalizada.</p>}
          </Row>
          <Row className="flex-col !items-stretch">
            <p className="text-caption font-semibold text-ink-3">Sugestões</p>
            <div className="flex flex-wrap gap-2">{AUTONOMOUS_PROSPECTING_NICHE_SUGGESTIONS.filter((suggestion) => !niches.some((niche) => normalizeNiche(niche) === normalizeNiche(suggestion))).map((suggestion) => <button key={suggestion} type="button" onClick={() => addNiche(suggestion)} disabled={niches.length >= 10} className="min-h-tap rounded-full bg-surface-2 px-4 text-caption text-ink-2 hover:bg-surface-3 disabled:opacity-45">+ {suggestion}</button>)}</div>
            <p className="text-caption text-ink-3">Nichos personalizados são comparados com nomes e categorias publicados pela fonte. A cobertura pode variar conforme o termo usado.</p>
          </Row>
        </> : null}
      </Group>
    </fieldset>

    <div className="space-y-3">
      {notice ? <p role="status" className="rounded-card bg-brand-soft px-4 py-3 text-body text-brand-ink">{notice}</p> : null}
      {error ? <p role="alert" className="rounded-card bg-danger/10 px-4 py-3 text-body text-danger">{error}</p> : null}
      <Button variant="primary" onClick={() => void save()} disabled={busy} className="w-full sm:w-auto">
        {busy ? <CircleNotchIcon size={16} aria-hidden="true" className="animate-spin motion-reduce:animate-none" /> : null}{busy ? 'Salvando…' : 'Salvar automação'}
      </Button>
    </div>
  </div>;
}

function normalizeNiche(niche: string) {
  return niche.normalize('NFD').replace(/[\u0300-\u036f]/g, '').trim().replace(/\s+/g, ' ').toLocaleLowerCase('pt-BR');
}

function getNextRunLabel(time: string) {
  const now = new Date();
  const parts = new Intl.DateTimeFormat('en-US', {
    timeZone: 'America/Sao_Paulo', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', hourCycle: 'h23'
  }).formatToParts(now);
  const part = (type: Intl.DateTimeFormatPartTypes) => parts.find((item) => item.type === type)?.value ?? '';
  const today = `${part('year')}-${part('month')}-${part('day')}`;
  const next = new Date(`${today}T12:00:00-03:00`);
  if (Number(part('hour')) >= Number(time.slice(0, 2))) next.setUTCDate(next.getUTCDate() + 1);
  return `${new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', weekday: 'long', day: '2-digit', month: '2-digit' }).format(next)} às ${time}`;
}
