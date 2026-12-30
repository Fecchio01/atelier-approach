import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, test, vi } from 'vitest';

vi.mock('@/lib/auth', () => ({
  getCurrentUser: vi.fn(async () => ({
    id: 'profile-layout-test',
    name: 'Ana Souza',
    email: 'ana@atelier.local',
    image: null
  })),
  signOut: vi.fn()
}));

vi.mock('@/lib/db', () => ({ prisma: {
  serviceCatalogItem: { findMany: vi.fn(async () => [
    { id: 'monthly', name: 'Plano mensal', price: '199.90', billingType: 'MONTHLY', isActive: true },
    { id: 'archived', name: 'Implantação antiga', price: '500.00', billingType: 'ONE_TIME', isActive: false }
  ]) },
  crmSettings: { findUnique: vi.fn(async () => ({ followUpDelayDays: 3 })) },
  agentAutomationSettings: { findUnique: vi.fn(async () => null) },
  messageTemplate: { findMany: vi.fn(async () => []) },
  lead: { findMany: vi.fn(async () => []) }
} }));

// The appearance control reads the theme cookie and refreshes the browser chrome.
vi.mock('next/headers', () => ({ cookies: async () => ({ get: () => undefined }) }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }), redirect: vi.fn() }));

vi.mock('@/lib/company-brand', () => ({ getCompanyBrand: vi.fn(async () => ({ primary: '#a7d81a', secondary: null, logo: null })) }));
vi.mock('@/lib/company-values', () => ({ getCompanyFormValues: vi.fn(async () => ({ name: 'Aurora', niche: 'Clima', offering: 'Instalação', targets: ['loja'], cities: [], startingCapital: null, monthlyProfit: null, prospectsPerDay: 10, existingClients: null })) }));

import { getCurrentUser } from '@/lib/auth';
import SettingsPage from '../../app/(app)/configuracoes/page';

afterEach(() => vi.unstubAllGlobals());

describe('profile settings layout', () => {
  test('shows commercial settings by default with active and archived services and current delay', async () => {
    vi.stubGlobal('React', React);
    const markup = renderToStaticMarkup(await SettingsPage({ searchParams: Promise.resolve({}) }));
    for (const part of ['Dados da empresa', 'Serviços', 'Prazo de retorno']) expect(markup).toContain(part);
    expect(markup).toContain('Plano mensal');
    expect(markup).toContain('199,90');
    expect(markup).toContain('Mensal');
    expect(markup).toContain('Implantação antiga');
    expect(markup).toContain('Cobrança única');
    expect(markup).toContain('Arquivado');
    expect(markup).toContain('Editar Plano mensal');
    expect(markup).toContain('Arquivar Plano mensal');
    expect(markup).not.toContain('Arquivar Implantação antiga');
    expect(markup).toContain('Novo serviço');
    expect(markup).toContain('Adicionar serviço');
    expect(markup).toContain('Intervalo do follow-up (dias)');
    expect(markup).toContain('Salvar intervalo');
    expect(markup).toContain('value="3"');
  });
  test('a seller reads services, return time and daily research without buttons the server refuses', async () => {
    vi.stubGlobal('React', React);
    vi.mocked(getCurrentUser).mockResolvedValueOnce({ id: 'seller', name: 'Rui', email: 'rui@atelier.local', image: null, role: 'SELLER' } as never);
    const markup = renderToStaticMarkup(await SettingsPage({ searchParams: Promise.resolve({}) }));
    for (const shown of ['Plano mensal', '3 dias', 'Pesquisa diária', 'Sorteio automático', 'Só o dono ou um gestor muda esta parte.']) expect(markup).toContain(shown);
    for (const hidden of ['Editar Plano mensal', 'Arquivar Plano mensal', 'Adicionar serviço', 'Salvar intervalo', 'Salvar automação', 'Dados da empresa']) expect(markup).not.toContain(hidden);
  });
  test('organizes account, security and commercial settings in accessible horizontal tabs', async () => {
    vi.stubGlobal('React', React);
    const markup = renderToStaticMarkup(await SettingsPage({ searchParams: Promise.resolve({}) }));
    expect(markup).toContain('aria-label="Categorias de configurações"');
    expect(markup).toContain('role="tablist"');
    expect(markup).toContain('role="tab"');
    expect(markup).toContain('aria-selected="true"');
    expect(markup).toContain('id="settings-tab-account"');
    expect(markup).toContain('id="settings-tab-security"');
    expect(markup).toContain('id="settings-tab-commercial"');
    expect(markup).toContain('id="settings-tab-automation"');
    // No summary cards repeating what is right below.
    expect(markup).not.toContain('Resumo da conta');
    expect(markup).toContain('Algumas telas ainda ficam pretas');
    expect(markup).toContain('Voltar ao painel');
    expect(markup).toContain('Nome exibido');
    expect(markup).toContain('role="img" aria-label="Ana Souza: foto de perfil"');
    expect(markup).toContain('aria-label="Editar foto de perfil"');
    expect(markup).not.toContain('placeholder="https://..."');
    expect(markup).toContain('E-mail de acesso');
    expect(markup).toContain('aria-expanded="false"');
    expect(markup).toContain('Alterar senha');
    expect(markup).toContain('hidden=""');
    expect(markup).toContain('Confirmar nova senha');
    expect(markup).toContain('Salvar perfil');
    expect(markup).toContain('Atualizar senha');
  });

  test('the seller sees services and the return period, not the company data or brand', async () => {
    vi.stubGlobal('React', React);
    vi.mocked(getCurrentUser).mockResolvedValueOnce({ id: 'seller', name: 'Elisa', email: 'elisa@atelier.local', role: 'SELLER' } as never);
    const markup = renderToStaticMarkup(await SettingsPage({ searchParams: Promise.resolve({}) }));
    expect(markup).not.toContain('Cores e logo');
    expect(markup).not.toContain('Dados da empresa');
    expect(markup).toContain('Pesquisa diária de empresas');
    expect(markup).not.toMatch(/atelier-(green|surface|line)|text-white|bg-black|text-xs/);
  });

  test('opens the security tab when a password error is present', async () => {
    vi.stubGlobal('React', React);
    const markup = renderToStaticMarkup(await SettingsPage({ searchParams: Promise.resolve({ password: 'current' }) }));
    const securityTab = markup.match(/<button[^>]*id="settings-tab-security"[^>]*>/)?.[0];

    expect(securityTab).toBeDefined();
    expect(securityTab ?? '').toContain('aria-selected="true"');
    expect(markup).toContain('A senha atual não confere.');
    expect(markup).toContain('aria-expanded="true"');
  });
});
