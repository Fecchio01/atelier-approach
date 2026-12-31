'use client';

import { contactProps, contactSavedEvent } from '@/lib/contact-outcome';
import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { WarningCircleIcon } from '@phosphor-icons/react';
import { DarwinCompanion, type DarwinMode } from './darwin-companion';
import { useDarwinPresence } from './darwin-presence';
import { Button, buttonClass, Card, EmptyState } from './ui';
import { Menu, type MenuItem } from './ui/menu';
import { Sheet } from './ui/sheet';
import { useToast } from './ui/toast';
import { normalizePublishedPhone, phoneToWhatsAppHref, toWhatsAppHref } from '@/lib/contact-links';
import { getBusinessNicheLabel } from '@/lib/business-category';
import { plural } from '@/lib/labels';
import { isCampaignBatchReady } from '@/lib/research/campaign-batch';
import { splitForApproach, whySuggested } from '@/lib/research/daily-list';
import { AUTONOMOUS_NATIONAL_SEARCH_VERSION } from '@/lib/research/autonomous';
import type { ShortfallExplanation } from '@/lib/research/campaign-recovery';
type FeedbackReason = 'DUPLICATE' | 'WRONG_NICHE' | 'INVALID_BUSINESS' | 'INSUFFICIENT_DATA' | 'OTHER';
const feedbackReasonLabels: Record<FeedbackReason, string> = {
  DUPLICATE: 'Duplicada',
  WRONG_NICHE: 'Nicho incorreto',
  INVALID_BUSINESS: 'Empresa inválida',
  INSUFFICIENT_DATA: 'Dados insuficientes',
  OTHER: 'Outro motivo'
};

export type ProspectAnalysis = {
  fitScore: number;
  matchBasis: 'NAME_AND_CATEGORY' | 'CATEGORY' | 'NAME' | 'NONE';
  matchedTerms: string[];
  dataCompleteness: number;
  recommendation: string;
  summary: string;
  availableChannels: string[];
  analyzedBy: string;
};
export type AutonomousCandidate = {
  id: string;
  source: string;
  leadId: string | null;
  leadIsDiscarded: boolean;
  discardedAt: string | null;
  name: string;
  status: 'NEW' | 'REVIEW_IDENTITY' | 'APPROVED' | 'REJECTED' | 'PROMOTED';
  category: string | null;
  address: string | null;
  phone: string | null;
  website: string | null;
  instagram: string | null;
  whatsapp: string | null;
  imageUrl: string | null;
  commercialAnalysis: ProspectAnalysis | null;
  feedbackReason?: FeedbackReason | null;
  calibrationHint?: string | null;
  evidence: Array<{ id: string; field: string; value: string | null; source: string; verified: boolean }>;
};
export type AutonomousCampaign = {
  id: string;
  nationalFallbackUsed?: boolean;
  nationalSearchVersion?: number;
  idempotencyKey: string;
  name: string;
  niche: string;
  region: string;
  city: string | null;
  status: 'QUEUED' | 'RUNNING' | 'COMPLETED' | 'FAILED' | 'CANCELLED';
  maxCandidates: number;
  candidateCount: number;
  completedAreas: number;
  maxAreas: number;
  error: string | null;
  /** Why a finished list is short. */
  shortfall?: 'SOURCE_DOWN' | 'EXHAUSTED' | 'PARTIAL' | null;
  /** The reason on screen, worked out on the server. */
  explanation?: ShortfallExplanation | null;
  updatedAt?: string;
  createdAt: string;
  candidates: Array<{ candidate: AutonomousCandidate; firstSeenAt: string }>;
};

// Same wait as lib/research/campaign-recovery, which cannot be loaded in the browser.
const STALLED_AFTER_MS = 30 * 60_000;

// What `resume-today` answers when it did not start a new round.
const refusals: Record<string, string> = {
  paused: 'As automações estão pausadas. Retome para o Darwin voltar a procurar.',
  search_exhausted: 'Não há mais onde procurar hoje. Mude o nicho ou a cidade.',
  rounds_exhausted: 'As tentativas de hoje terminaram.',
  resumed_recently: 'O Darwin tentou há pouco. Espere alguns minutos.',
  batch_ready: 'A lista de hoje já está completa.'
};

const stateWords: Record<DarwinMode, string> = {
  idle: 'pronto', queued: 'na fila', thinking: 'pensando', working: 'pesquisando', attention: 'precisa de atenção', complete: 'pesquisa concluída'
};
const endedWords = { COMPLETED: 'concluída', CANCELLED: 'cancelada', FAILED: 'com erro' } as const;

type Company = AutonomousCandidate & { niche: string };

export function AutonomousProspectingPanel({ initialCampaigns, dailyLimit, time, enabled, paused, manages }: {
  initialCampaigns: AutonomousCampaign[];
  dailyLimit: number;
  time: string;
  enabled: boolean;
  paused: boolean;
  manages: boolean;
}) {
  const [campaigns, setCampaigns] = useState(initialCampaigns);
  const [busy, setBusy] = useState(false);
  const [retrying, setRetrying] = useState(false);
  const [error, setError] = useState('');
  const [promotingId, setPromotingId] = useState<string | null>(null);
  const [rowError, setRowError] = useState<Record<string, string>>({});
  const [identityConfirmId, setIdentityConfirmId] = useState<string | null>(null);
  const [detailsId, setDetailsId] = useState<string | null>(null);
  const [showDiscarded, setShowDiscarded] = useState(false);
  const resumeAttempted = useRef(new Set<string>());
  const { setMode } = useDarwinPresence();
  const notify = useToast();

  /** The refresh does not carry the discard reason nor the calibration: keep what the page brought. */
  const replaceCampaigns = useCallback((next: AutonomousCampaign[]) => setCampaigns((current) => {
    const known = new Map(current.flatMap((campaign) => campaign.candidates.map(({ candidate }) => [candidate.id, candidate] as const)));
    return next.map((campaign) => ({
      ...campaign,
      candidates: campaign.candidates.map((item) => ({ ...item, candidate: {
        ...item.candidate,
        feedbackReason: item.candidate.feedbackReason ?? known.get(item.candidate.id)?.feedbackReason,
        calibrationHint: item.candidate.calibrationHint ?? known.get(item.candidate.id)?.calibrationHint
      } }))
    }));
  }), []);

  const refresh = useCallback(async () => {
    try {
      const response = await fetch('/api/agents/campaigns?scope=autonomous-today', { cache: 'no-store' });
      const data = await response.json() as { campaigns?: AutonomousCampaign[] };
      if (response.ok && Array.isArray(data.campaigns)) replaceCampaigns(data.campaigns);
    } catch { /* a later refresh can recover a temporary network failure */ }
  }, [replaceCampaigns]);

  useEffect(() => {
    const refreshWhenActive = () => {
      if (document.visibilityState === 'visible') void refresh();
    };

    // The page can be restored from App Router state or the browser's back/forward cache.
    // Re-read the persisted campaign whenever the user returns to Darwin.
    void refresh();
    window.addEventListener(contactSavedEvent, refreshWhenActive);
    window.addEventListener('pageshow', refreshWhenActive);
    window.addEventListener('focus', refreshWhenActive);
    document.addEventListener('visibilitychange', refreshWhenActive);

    return () => {
      window.removeEventListener(contactSavedEvent, refreshWhenActive);
      window.removeEventListener('pageshow', refreshWhenActive);
      window.removeEventListener('focus', refreshWhenActive);
      document.removeEventListener('visibilitychange', refreshWhenActive);
    };
  }, [refresh]);

  useEffect(() => {
    if (!campaigns.some((campaign) => campaign.status === 'QUEUED' || campaign.status === 'RUNNING')) return;
    const timer = window.setInterval(() => void refresh(), 15_000);
    return () => window.clearInterval(timer);
  }, [campaigns, refresh]);

  useEffect(() => {
    if (paused) return;
    const stalled = campaigns.find((campaign) => campaign.status === 'RUNNING' && campaign.updatedAt
      && Date.now() - Date.parse(campaign.updatedAt) >= STALLED_AFTER_MS);
    if (stalled?.updatedAt && !resumeAttempted.current.has(stalled.updatedAt)) {
      resumeAttempted.current.add(stalled.updatedAt);
      void fetch('/api/agents/campaigns/resume-today', { method: 'POST' })
        .then(() => refresh())
        .catch(() => { /* the hourly job starts it again if this request fails */ });
      return;
    }
    // A list that already says why it is short is left to the hourly job.
    const incomplete = campaigns.find((campaign) => campaign.status === 'COMPLETED' && !campaign.shortfall
      && campaign.candidateCount < campaign.maxCandidates
      && campaign.nationalSearchVersion !== AUTONOMOUS_NATIONAL_SEARCH_VERSION);
    if (!incomplete || resumeAttempted.current.has(incomplete.id)) return;
    resumeAttempted.current.add(incomplete.id);
    // Remember across visits: leaving Darwin and coming back must not restart the search
    // (which kept adding unrelated companies) once it was already resumed for this campaign.
    const storageKey = `darwin-resume-3:${incomplete.id}:${AUTONOMOUS_NATIONAL_SEARCH_VERSION}`;
    try {
      if (window.localStorage.getItem(storageKey)) return;
      window.localStorage.setItem(storageKey, String(Date.now()));
    } catch { /* storage can be unavailable; the in-memory guard still applies */ }
    void fetch('/api/agents/campaigns/resume-today', { method: 'POST' })
      .then(() => refresh())
      .catch(() => { /* scheduled automation will retry if this request fails */ });
  }, [campaigns, paused, refresh]);

  const latest = campaigns[0];
  const requested = campaigns.length ? campaigns.reduce((total, campaign) => total + campaign.maxCandidates, 0) : dailyLimit;
  // What is counted is what is listed, so the number never disagrees with the screen.
  const listed = (campaign: AutonomousCampaign) => campaign.candidates.filter(({ candidate }) => !candidate.discardedAt && candidate.status !== 'REJECTED').length;
  const found = campaigns.reduce((total, campaign) => total + listed(campaign), 0);
  const activeCampaign = campaigns.find((campaign) => campaign.status === 'RUNNING')
    ?? campaigns.find((campaign) => campaign.status === 'QUEUED');
  const companionMode: DarwinMode = activeCampaign?.status === 'RUNNING' ? 'working'
    : activeCampaign?.status === 'QUEUED' ? 'queued'
      : latest?.status === 'FAILED' || Boolean(latest?.error) ? 'attention'
        : latest?.status === 'COMPLETED' && isCampaignBatchReady(latest) ? 'complete' : 'idle';

  const stopped = paused ? 'As automações estão pausadas.' : !enabled ? 'A pesquisa diária está desligada.' : null;
  const resting = Boolean(stopped) && !activeCampaign;
  useEffect(() => {
    setMode(resting ? 'paused' : companionMode);
  }, [companionMode, resting, setMode]);
  const stateWord = resting ? 'pausado' : latest?.status === 'FAILED' && !activeCampaign ? 'com erro' : stateWords[companionMode];

  const situation = activeCampaign ? 'Procurando agora. As empresas aparecem aqui assim que chegam.'
    : found >= requested ? 'Lista completa. Comece pela primeira.'
      : campaigns.length ? `${found ? '' : 'Nenhuma ainda. '}Faltam ${requested - found}.`
        : stopped ?? `O Darwin ainda não pesquisou hoje. A rotina roda às ${time}.`;

  const companies: Company[] = campaigns.flatMap((campaign) => campaign.candidates
    .map(({ candidate }) => ({ ...candidate, niche: campaign.niche })));
  const visible = companies.filter((company) => !company.discardedAt && company.status !== 'REJECTED');
  const discarded = companies.filter((company) => company.discardedAt && !company.leadId);
  const { ready, onlyPhone, inFunnel } = splitForApproach(visible);
  const first = ready[0] ?? onlyPhone[0];
  const short = campaigns.filter((campaign) => campaign.explanation);
  // Researches in progress and short ones are already described above.
  const ended = campaigns.filter((campaign) => !campaign.explanation && campaign.status !== 'RUNNING' && campaign.status !== 'QUEUED');
  const details = companies.find((company) => company.id === detailsId);
  const confirming = companies.find((company) => company.id === identityConfirmId);

  function change(candidateId: string, patch: Partial<AutonomousCandidate>) {
    setCampaigns((current) => current.map((campaign) => ({
      ...campaign,
      candidates: campaign.candidates.map((item) => item.candidate.id === candidateId ? { ...item, candidate: { ...item.candidate, ...patch } } : item)
    })));
  }

  async function refreshNow() {
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/api/agents/campaigns?scope=autonomous-today', { cache: 'no-store' });
      const data = await response.json() as { campaigns?: AutonomousCampaign[]; error?: string };
      if (!response.ok || !Array.isArray(data.campaigns)) throw new Error(data.error ?? 'Não foi possível atualizar a lista.');
      replaceCampaigns(data.campaigns);
    } catch (refreshError) { setError(refreshError instanceof Error ? refreshError.message : 'Não foi possível atualizar a lista.'); }
    finally { setBusy(false); }
  }

  async function retry() {
    setRetrying(true);
    try {
      const response = await fetch('/api/agents/campaigns/resume-today', { method: 'POST' });
      const data = await response.json() as { resumed?: boolean; reason?: string };
      if (!response.ok) throw new Error();
      notify({ message: data.resumed ? 'O Darwin voltou a procurar.' : refusals[data.reason ?? ''] ?? 'Não há nova busca a fazer agora.' });
      await refresh();
    } catch { notify({ message: 'Não foi possível tentar de novo agora. Tente em alguns minutos.' }); }
    finally { setRetrying(false); }
  }

  async function addToFunnel(company: Company, confirmIdentityReview = false) {
    setIdentityConfirmId(null);
    setPromotingId(company.id);
    setRowError((current) => ({ ...current, [company.id]: '' }));
    try {
      const response = await fetch(`/api/agents/candidates/${encodeURIComponent(company.id)}/promote`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ confirmIdentityReview })
      });
      const data = await response.json() as { error?: string; leadId?: string; requiresIdentityReview?: boolean };
      if (response.status === 409 && data.requiresIdentityReview) {
        setIdentityConfirmId(company.id);
        return;
      }
      if (!response.ok || !data.leadId) throw new Error(data.error ?? 'Não foi possível adicionar ao funil.');
      change(company.id, { leadId: data.leadId, status: 'PROMOTED' });
      notify({ message: `${company.name} está no funil.` });
    } catch (failure) {
      setRowError((current) => ({ ...current, [company.id]: failure instanceof Error ? failure.message : 'Não foi possível adicionar. Tente de novo.' }));
    } finally {
      setPromotingId(null);
    }
  }

  /** Discarding can be taken back, so it asks for nothing but the reason and offers to undo. */
  async function setDiscarded(company: Company, reason: FeedbackReason | null) {
    setRowError((current) => ({ ...current, [company.id]: '' }));
    try {
      const response = await fetch(`/api/agents/candidates/${encodeURIComponent(company.id)}/discard`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(reason ? { action: 'discard', reason } : { action: 'restore' })
      });
      const data = await response.json() as { error?: string };
      if (!response.ok) throw new Error(data.error ?? 'Não foi possível atualizar esta empresa.');
      change(company.id, { discardedAt: reason ? new Date().toISOString() : null, feedbackReason: reason });
      notify(reason
        ? { message: `${company.name} descartada.`, onUndo: () => void setDiscarded(company, null) }
        : { message: `${company.name} voltou para a lista.` });
    } catch (failure) {
      const message = failure instanceof Error ? failure.message : 'Não foi possível atualizar esta empresa.';
      setRowError((current) => ({ ...current, [company.id]: message }));
      notify({ message });
    }
  }

  const row = (company: Company) => <CompanyRow
    key={company.id}
    company={company}
    lead={company.id === first?.id}
    promoting={promotingId === company.id}
    error={rowError[company.id] ?? ''}
    onAdd={() => company.status === 'REVIEW_IDENTITY' ? setIdentityConfirmId(company.id) : void addToFunnel(company)}
    onDetails={() => setDetailsId(company.id)}
    onDiscard={(reason) => void setDiscarded(company, reason)}
    onRestore={() => void setDiscarded(company, null)}
  />;

  return <section aria-labelledby="darwin-title" className="space-y-section">
    <header data-testid="page-heading" className="flex items-center gap-3">
      <DarwinCompanion mode={companionMode} size={80} />
      <div className="min-w-0 flex-1">
        <p className="text-caption font-semibold text-[color:var(--ui-eyebrow)]">Pesquisa diária</p>
        <h1 id="darwin-title" className="text-largetitle font-bold text-ink">Darwin</h1>
        <p className="text-headline font-semibold text-ink">{found} de {requested} empresas hoje</p>
        <p role="status" className="text-caption text-ink-3 md:text-body">{situation}</p>
        <p className="text-caption text-ink-3">Estado: {stateWord}</p>
      </div>
      <Menu label="Opções da lista" items={[
        { label: busy ? 'Atualizando…' : 'Atualizar lista', onSelect: () => void refreshNow() },
        ...(discarded.length ? [{ label: `${showDiscarded ? 'Ocultar' : 'Ver'} descartadas (${discarded.length})`, onSelect: () => setShowDiscarded((value) => !value) }] : [])
      ]} />
    </header>

    {error ? <p role="alert" className="rounded-card bg-danger/10 px-4 py-3 text-body text-danger">{error}</p> : null}
    {stopped && campaigns.length ? <p className="rounded-card bg-warning/10 px-4 py-3 text-body text-ink">{stopped} {manages ? 'Retome ou ligue em Rotina, no fim da tela.' : 'Peça ao dono ou gestor para retomar.'}</p> : null}

    {campaigns.filter((campaign) => campaign.status === 'RUNNING' || campaign.status === 'QUEUED').map((campaign) => {
      const progress = Math.min(100, Math.round(campaign.completedAreas / Math.max(1, campaign.maxAreas) * 100));
      return <div key={campaign.id} className="px-4">
        <p className="flex flex-wrap justify-between gap-x-3 text-caption text-ink-3"><span>{campaign.status === 'QUEUED' ? 'Na fila' : 'Procurando'}: {campaign.niche} em {placeOf(campaign)}</span><span>{campaign.completedAreas} de {campaign.maxAreas} áreas</span></p>
        <div role="progressbar" aria-label={`Progresso de ${campaign.niche}`} aria-valuenow={progress} aria-valuemin={0} aria-valuemax={100} className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-surface-2"><div className="h-full rounded-full bg-brand transition-[width] duration-300 motion-reduce:transition-none" style={{ width: `${progress}%` }} /></div>
        {campaign.error ? <p className="mt-1.5 text-caption text-warning">{campaign.error}</p> : null}
      </div>;
    })}

    {short.length ? <ul className="divide-y divide-line rounded-card bg-surface-1">{short.map((campaign) => {
      const explanation = campaign.explanation!;
      return <li key={campaign.id} className="flex items-start gap-3 px-4 py-3">
        <WarningCircleIcon size={20} weight="fill" aria-hidden="true" className="mt-0.5 shrink-0 text-warning" />
        <div className="min-w-0">
          <h2 className="text-caption font-semibold text-ink-3">{capitalize(campaign.niche)} em {placeOf(campaign)}: {plural(campaign.maxCandidates, 'pedida', 'pedidas')}, {plural(listed(campaign), 'encontrada', 'encontradas')}</h2>
          <p className="text-body font-semibold text-ink">{explanation.title}</p>
          {explanation.next ? <p className="text-caption text-ink-3">{explanation.next}</p> : null}
          <div className="-ml-4 flex flex-wrap items-center">
            {explanation.canRetry ? <Button variant="quiet" onClick={() => void retry()} disabled={retrying}>{retrying ? 'Tentando…' : 'Tentar de novo'}</Button> : null}
            <Link href={`/pesquisa?nicho=${encodeURIComponent(campaign.niche)}`} className={buttonClass('quiet')}>Outra cidade</Link>
            {manages ? <Link href="/configuracoes?aba=automacao" className={buttonClass('quiet')}>Mudar nichos</Link> : null}
          </div>
        </div>
      </li>;
    })}</ul> : null}

    <CompanyList title="Para abordar" companies={ready} render={row} />
    <CompanyList title="Só telefone e endereço" companies={onlyPhone} render={row} />
    <CompanyList title="Já no funil" companies={inFunnel} render={row} />
    {showDiscarded ? <CompanyList title="Descartadas" companies={discarded} render={row} /> : null}
    {ended.length ? <section aria-label="Pesquisas de hoje">
      <h2 className="px-4 pb-2 text-caption font-semibold text-ink-3">Pesquisas de hoje</h2>
      <ul className="divide-y divide-line rounded-card bg-surface-1">{ended.map((campaign) => <li key={campaign.id} className="px-4 py-3 [overflow-wrap:anywhere]">
        <p className="text-body text-ink">{capitalize(campaign.niche)} em {placeOf(campaign)}: {endedWords[campaign.status as keyof typeof endedWords]}</p>
        {campaign.error ? <p className="text-caption text-ink-3">{campaign.error}</p> : null}
      </li>)}</ul>
    </section> : null}
    {!campaigns.length ? <Card><EmptyState
      title="Nenhuma empresa hoje"
      description={stopped ? `${stopped} ${manages ? 'Retome ou ligue em Rotina, no fim da tela.' : 'Peça ao dono ou gestor para retomar.'}` : `A lista aparece aqui depois das ${time}. Se quiser começar antes, pesquise você mesmo.`}
      action={<Link href="/pesquisa" className={buttonClass('primary')}>Pesquisar empresas</Link>}
    /></Card> : null}

    <Sheet open={Boolean(confirming)} onClose={() => setIdentityConfirmId(null)} title="Conferir antes de adicionar" description={confirming ? `Os dados publicados de ${confirming.name} têm divergências. Abra o mapa ou o perfil e confira se é a mesma empresa.` : undefined}>
      <div className="mt-4 flex flex-wrap justify-end gap-2">
        <Button onClick={() => setIdentityConfirmId(null)}>Cancelar</Button>
        <Button variant="primary" onClick={() => confirming && void addToFunnel(confirming, true)}>Adicionar mesmo assim</Button>
      </div>
    </Sheet>
    <Sheet open={Boolean(details)} onClose={() => setDetailsId(null)} title={details?.name ?? 'Análise'}>
      {details ? <Analysis company={details} /> : null}
    </Sheet>
  </section>;
}

function CompanyList({ title, companies, render }: { title: string; companies: Company[]; render: (company: Company) => React.ReactNode }) {
  if (!companies.length) return null;
  return <section aria-label={title}>
    <h2 className="px-4 pb-2 text-caption font-semibold text-ink-3">{title} ({companies.length})</h2>
    <ul className="divide-y divide-line rounded-card bg-surface-1">{companies.map(render)}</ul>
  </section>;
}

function CompanyRow({ company, lead, promoting, error, onAdd, onDetails, onDiscard, onRestore }: {
  company: Company;
  /** The first of the list: its main contact is the one primary action of the screen. */
  lead: boolean;
  promoting: boolean;
  error: string;
  onAdd: () => void;
  onDetails: () => void;
  onDiscard: (reason: FeedbackReason) => void;
  onRestore: () => void;
}) {
  const published = toWhatsAppHref(company.whatsapp);
  const phone = normalizePublishedPhone(company.phone);
  const whatsapp = published ?? phoneToWhatsAppHref(phone);
  const whatsappNumber = whatsapp ? `+${new URL(whatsapp).pathname.replace(/\D/g, '')}` : null;
  const recordedMapsUrl = company.evidence.find(({ field, value }) => field === 'googleMapsUrl' && value)?.value ?? null;
  const maps = safeExternalUrl(recordedMapsUrl)
    ?? `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(`${company.name}${company.address ? `, ${company.address}` : ''}`)}`;
  const website = safeExternalUrl(company.website);
  const instagram = safeExternalUrl(company.instagram);
  // Nothing to record for a company set aside, or whose identity is still unconfirmed.
  const contact = company.leadId ? (company.leadIsDiscarded ? {} : contactProps(company.name, { leadId: company.leadId }))
    : company.discardedAt || company.status === 'REJECTED' || company.status === 'REVIEW_IDENTITY' ? {} : contactProps(company.name, { candidateId: company.id });
  const contacts = [
    whatsapp ? { label: published ? 'Abrir WhatsApp' : 'WhatsApp', href: whatsapp, name: `WhatsApp de ${company.name}` } : null,
    phone ? { label: 'Ligar', href: `tel:${phone}`, name: `Ligar para ${company.name}` } : null,
    instagram ? { label: 'Instagram', href: instagram, name: `Instagram de ${company.name}` } : null,
    website ? { label: 'Site', href: website, name: `Site de ${company.name}` } : null
  ].filter((contact) => contact !== null);
  const discarded = Boolean(company.discardedAt) || company.status === 'REJECTED';
  const menu: MenuItem[] = [
    { label: 'Abrir no Google Maps', onSelect: () => window.open(maps, '_blank', 'noopener,noreferrer') },
    { label: 'Ver análise', onSelect: onDetails },
    ...(company.leadId || discarded ? [] : Object.entries(feedbackReasonLabels).map(([reason, label]) => (
      { label: `Descartar: ${label.toLocaleLowerCase('pt-BR')}`, onSelect: () => onDiscard(reason as FeedbackReason) })))
  ];

  return <li className="px-4 py-3">
    <article aria-label={company.name}>
      <div className="flex items-start justify-between gap-2">
        <div className="min-w-0 pt-1">
          <h3 className="text-headline font-semibold text-ink [overflow-wrap:anywhere]">{company.name}</h3>
          <p className="text-caption text-ink-3 [overflow-wrap:anywhere]">{[company.category ? getBusinessNicheLabel(company.category) : null, company.address].filter(Boolean).join(' · ') || 'Sem categoria nem endereço'}</p>
        </div>
        <Menu label={`Opções de ${company.name}`} items={menu} />
      </div>
      <p className="mt-1 text-body text-ink-2">{whySuggested(company, company.niche)}</p>
      {company.status === 'REVIEW_IDENTITY' ? <p className="text-caption font-semibold text-warning">Conferir identidade antes de abordar.</p> : null}
      {discarded ? <p className="text-caption text-ink-3">Descartada{company.feedbackReason ? `: ${feedbackReasonLabels[company.feedbackReason].toLocaleLowerCase('pt-BR')}` : ''}.</p> : null}
      <div className="mt-2 flex flex-wrap items-center gap-2">
        {contacts.map((link, index) => <a key={link.label} {...(link.href === whatsapp || link.href.startsWith('tel:') ? contact : {})} href={link.href} aria-label={link.name} {...(link.href.startsWith('tel:') ? {} : { target: '_blank', rel: 'noreferrer' })} className={buttonClass(lead && index === 0 ? 'primary' : 'secondary')}>{link.label}</a>)}
        {company.leadId ? <Link href={`/crm?lead=${encodeURIComponent(company.leadId)}`} className={buttonClass('quiet')}>{company.leadIsDiscarded ? 'Na lixeira do funil' : 'Abrir no funil'}</Link>
          : discarded ? company.discardedAt ? <Button variant="quiet" onClick={onRestore}>Restaurar</Button> : null
            : <Button variant="quiet" onClick={onAdd} disabled={promoting}>{promoting ? 'Adicionando…' : 'Adicionar ao funil'}</Button>}
      </div>
      {whatsappNumber ? <p className="mt-2 text-caption text-ink-3">{published ? 'WhatsApp' : 'Telefone publicado, abrir no WhatsApp'}: <a {...contact} href={whatsapp!} target="_blank" rel="noreferrer" className="inline-flex min-h-tap items-center underline underline-offset-2 hover:text-ink desk:min-h-9">{whatsappNumber}</a></p>
        : company.whatsapp ? <p className="mt-2 text-caption text-ink-3">Link de WhatsApp indisponível</p> : null}
      {error ? <p role="alert" className="mt-2 text-caption text-danger">{error}</p> : null}
    </article>
  </li>;
}

function Analysis({ company }: { company: Company }) {
  const analysis = company.commercialAnalysis;
  return <div className="mt-3 grid gap-2 text-body text-ink-2 [overflow-wrap:anywhere]">
    <p className="font-semibold text-ink">{analysis?.recommendation ?? 'Análise não disponível'}</p>
    <p>{analysis?.summary ?? 'Aguardando a análise dos dados publicados.'}</p>
    <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-1 text-caption">
      <dt className="text-ink-3">Aderência ao nicho</dt><dd>{analysis?.fitScore ?? 0}%</dd>
      <dt className="text-ink-3">Campos preenchidos</dt><dd>{analysis?.dataCompleteness ?? 0}%</dd>
      <dt className="text-ink-3">Telefone</dt><dd>{company.phone ?? 'Não informado'}</dd>
      <dt className="text-ink-3">Endereço</dt><dd>{company.address ?? 'Não informado'}</dd>
      <dt className="text-ink-3">Fonte</dt><dd>{company.source} · {plural(company.evidence.length, 'evidência guardada', 'evidências guardadas')}</dd>
    </dl>
    {company.calibrationHint ? <p className="text-caption">{company.calibrationHint}</p> : null}
    <p className="text-caption text-ink-3">A aderência compara textos publicados; não é chance de venda.</p>
  </div>;
}

function placeOf(campaign: AutonomousCampaign) {
  return campaign.nationalFallbackUsed ? 'todo o Brasil' : campaign.city ?? campaign.region;
}

const capitalize = (value: string) => value.charAt(0).toLocaleUpperCase('pt-BR') + value.slice(1);

function safeExternalUrl(value: string | null) {
  if (!value) return null;
  try { const url = new URL(value); return url.protocol === 'https:' || url.protocol === 'http:' ? url.toString() : null; }
  catch { return null; }
}
