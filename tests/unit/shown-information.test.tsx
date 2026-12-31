import * as React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, test, vi } from 'vitest';

vi.stubGlobal('React', React);
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: () => undefined, push: () => undefined }), usePathname: () => '/agentes', useSearchParams: () => new URLSearchParams() }));

import { AgentAutomationControl } from '../../components/agent-automation-control';
import { AutonomousProspectingPanel, type AutonomousCampaign, type AutonomousCandidate } from '../../components/autonomous-prospecting-panel';
import { ServiceCatalogSettings } from '../../components/commercial-settings-form';
import { darwinStatus } from '../../components/darwin-presence';

const read = (node: React.ReactElement) => renderToStaticMarkup(node).replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ');

describe('services for who cannot change them', () => {
  const services = [{ id: 's', name: 'Site', price: '1000', billingType: 'ONE_TIME' as const, isActive: true, scope: 'Lojas sem site', deliverables: 'Cinco páginas', restrictions: 'Sem loja virtual' }];

  test('scope, deliverables and restrictions can be read', () => {
    const text = read(<ServiceCatalogSettings services={services} canEdit={false} />);

    for (const written of ['Lojas sem site', 'Cinco páginas', 'Sem loja virtual']) expect(text).toContain(written);
  });
});

describe('the routine on the Darwin screen', () => {
  const routine = { time: '09:00', dailyLimit: 10, niches: [], lastRun: null, activeCadences: 0, waitingTasks: 0, manages: false };

  test('says when the next search window is', () => {
    expect(read(<AgentAutomationControl {...routine} initiallyPaused={false} enabled />)).toMatch(/Próxima janela \S+, \d\d\/\d\d às 09:00/);
  });

  test('announces no window while paused or turned off', () => {
    expect(read(<AgentAutomationControl {...routine} initiallyPaused enabled />)).not.toContain('Próxima janela');
    expect(read(<AgentAutomationControl {...routine} initiallyPaused={false} enabled={false} />)).not.toContain('Próxima janela');
  });
});

const company = (id: string, data: Partial<AutonomousCandidate>): AutonomousCandidate => ({
  id, source: 'teste', leadId: null, leadIsDiscarded: false, discardedAt: null, name: id, status: 'NEW', category: 'padaria', address: null,
  phone: null, website: null, instagram: null, whatsapp: null, imageUrl: null, commercialAnalysis: null, evidence: [], ...data
});
const campaign = (id: string, data: Partial<AutonomousCampaign>): AutonomousCampaign => ({
  id, idempotencyKey: `autonomous:${id}`, name: id, niche: 'padaria', region: 'RJ', city: 'Niterói', status: 'COMPLETED', maxCandidates: 1,
  candidateCount: 1, completedAreas: 1, maxAreas: 1, error: null, createdAt: '2026-10-02T12:00:00Z', candidates: [], ...data
});
const screen = (campaigns: AutonomousCampaign[], options: { paused?: boolean } = {}) =>
  read(<AutonomousProspectingPanel initialCampaigns={campaigns} dailyLimit={10} time="09:00" enabled paused={options.paused ?? false} manages={false} />);
const listing = (...companies: AutonomousCandidate[]) => campaign('a', { maxCandidates: companies.length, candidateCount: companies.length, candidates: companies.map((candidate) => ({ candidate, firstSeenAt: '2026-10-02T12:00:00Z' })) });

describe('a company Darwin suggests', () => {
  test('has its WhatsApp number written, saying where it came from', () => {
    expect(screen([listing(company('a', { whatsapp: '+55 21 99999-1111' }))])).toContain('WhatsApp: +5521999991111');
    expect(screen([listing(company('b', { phone: '+55 21 98888-2222' }))])).toContain('Telefone publicado, abrir no WhatsApp: +5521988882222');
  });

  test('says when the published WhatsApp cannot be used', () => {
    expect(screen([listing(company('c', { whatsapp: 'chame no zap' }))])).toContain('Link de WhatsApp indisponível');
  });
});

describe('the researches of the day', () => {
  test('keep their place and how they ended', () => {
    const text = screen([campaign('a', {}), campaign('b', { niche: 'oficina', city: null, status: 'CANCELLED', error: 'Cancelada pela equipe.' })]);

    expect(text).toContain('Padaria em Niterói: concluída');
    expect(text).toContain('Oficina em RJ: cancelada');
    expect(text).toContain('Cancelada pela equipe.');
  });
});

describe('Darwin state in words', () => {
  test('is written on his screen', () => {
    expect(screen([campaign('a', { status: 'RUNNING' })])).toContain('Estado: pesquisando');
    expect(screen([campaign('a', {})], { paused: true })).toContain('Estado: pausado');
    expect(screen([campaign('a', { status: 'FAILED', error: 'A fonte não respondeu.' })])).toContain('Estado: com erro');
  });

  test('names a pause and an error for whoever does not see the dot', () => {
    expect((darwinStatus as Record<string, string>).paused).toBe('Pesquisa pausada');
    expect(darwinStatus.attention).toContain('erro');
  });
});
