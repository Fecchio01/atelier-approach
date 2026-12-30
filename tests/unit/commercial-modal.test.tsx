import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { describe, expect, it, vi } from 'vitest';

vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

// Icon loading is unrelated to commercial behavior; keep the real modal and controls.
vi.mock('@phosphor-icons/react', () => ({
  ArrowSquareOutIcon: () => null, FileTextIcon: () => null, GlobeIcon: () => null, InstagramLogoIcon: () => null,
  MapPinIcon: () => null, PhoneIcon: () => null, StorefrontIcon: () => null,
  TrashIcon: () => null, WhatsappLogoIcon: () => null, XIcon: () => null, CheckIcon: () => null, DotsThreeIcon: () => null, CircleNotchIcon: () => null, ChatTextIcon: () => null
}));

import { LeadDetailModal } from '../../components/lead-detail-modal';
import type { CrmLead } from '../../components/kanban-board';

const lead: CrmLead = {
  id: 'lead', name: 'Oficina', osmId: 'node/1', phone: null, website: null,
  instagram: null, whatsapp: null, address: null, category: null, latitude: null,
  longitude: null, stage: 'CONTACTED', stageEnteredAt: '2026-09-01T10:00:00.000Z', saleValue: null, mrr: null, activities: [], followUps: []
};

function render(overrides: Partial<CrmLead> & { meetingAt?: string | null } = {}) {
  vi.stubGlobal('React', React);
  return renderToStaticMarkup(React.createElement(LeadDetailModal, {
    lead: { ...lead, ...overrides }, onClose: () => {}, onUpdated: () => {}, onDeleted: () => {},
    services: [{ id: 'monthly', name: 'Plano mensal', price: '199.90', billingType: 'MONTHLY' }],
    followUpDelayDays: 3
  }));
}

describe('commercial lead controls', () => {
  it('never extracts a different WhatsApp number from a short link query', () => {
    const html = render({ whatsapp: 'http://wa.link/dead123?text=5511999999999', phone: '+55 11 99999-8888' });
    expect(html).not.toContain('href="https://wa.me/');
    expect(html).toContain('href="tel:+5511999998888"');
  });

  it('uses an explicitly published WhatsApp number without claiming registration was tested', () => {
    const html = render({ whatsapp: '+55 11 99999-8888' });
    expect(html).toContain('href="https://wa.me/5511999998888"');
    expect(html).toContain('WhatsApp publicado');
  });

  it('keeps the source telephone visible when it contains multiple unnormalized numbers', () => {
    const html = render({ phone: '+55 11 3333-0000 / +55 11 99999-8888' });
    expect(html).toContain('+55 11 3333-0000 / +55 11 99999-8888');
    expect(html).not.toContain('href="tel:');
    expect(html).toContain('WhatsApp não confirmado');
  });

  it('keeps the initial contact section focused on contact and offers a separate sales tab', () => {
    const html = render();
    expect(html).toContain('Venda');
    expect(html).not.toContain('Plano mensal');
    expect(html).not.toContain('Fechar negócio');
    expect(html).toContain('Descartar empresa');
    expect(html).not.toContain('value="WON"');
    expect(html).not.toContain('>Próxima ação</button>');
    expect(html).not.toContain('Canal da atividade');
    expect(html).not.toContain('type="datetime-local"');
    expect(html).not.toContain('Agendar follow-up');
  });

  it('allows manually scheduling a follow-up from active funnel stages after contact', () => {
    const html = render({ stage: 'IN_CONVERSATION' });

    expect(html).toContain('Agendar follow-up');
  });

  it('offers a date and time for the meeting stage and shows the saved São Paulo time', () => {
    const html = render({ stage: 'MEETING', meetingAt: '2026-10-15T12:00:00.000Z' });

    expect(html).toContain('Data e hora da reunião');
    expect(html).toContain('value="2026-10-15T09:00"');
  });

  it('explains automatic scheduling and displays the pending follow-up date', () => {
    const html = render({ stage: 'FOLLOW_UP', followUps: [{ id: 'follow-up', state: 'PENDING', dueDate: '2026-10-08T14:30:00.000Z' }] });
    expect(html).toContain('3 dias');
    expect(html).toContain('2026-10-08T14:30:00.000Z');
    expect(html).toContain('Reagendar follow-up');
    expect(html).toContain('Concluir follow-up');
    expect(html).toContain('Cancelar follow-up');
  });

  it('shows financial corrections for an already won lead in contact', () => {
    const html = render({ stage: 'WON', saleValue: '699.90', mrr: '199.90' });
    expect(html).not.toContain('Salvar valores da venda');
    expect(html).not.toContain('699,90');
    expect(html).not.toContain('199,90');
    expect(html).not.toContain('>Fechar negócio</button>');
  });

  it('shows stage, contacts and next action above the sections', () => {
    const html = render({ whatsapp: '+55 11 99999-8888', nextAction: { label: 'Enviar material', at: '2027-01-12T15:00:00.000Z', ownerId: null } });
    const sections = html.indexOf('aria-label="Seções do lead"');
    for (const top of ['aria-label="Mover para etapa"', 'href="https://wa.me/', 'Enviar material', '12/01 às 12h']) {
      expect(html.indexOf(top)).toBeGreaterThan(-1);
      expect(html.indexOf(top)).toBeLessThan(sections);
    }
  });

  it('keeps erasing the history inside a menu that only owners and managers get', () => {
    expect(render()).toContain('aria-label="Mais opções"');
    expect(render()).not.toContain('Devolver para pesquisa');
    vi.stubGlobal('React', React);
    const seller = renderToStaticMarkup(React.createElement(LeadDetailModal, {
      lead, canDelete: false, services: [], followUpDelayDays: 3, onClose: () => {}, onUpdated: () => {}, onDeleted: () => {}
    }));
    expect(seller).not.toContain('Mais opções');
    expect(seller).toContain('Descartar empresa');
  });

  it('labels the company category as its niche and translates Overture category codes', () => {
    const html = render({ category: 'automotive_repair' });

    expect(html).toContain('Nicho');
    expect(html).toContain('Oficina mecânica');
    expect(html).not.toContain('automotive_repair');
  });

  it('does not guess a niche when the company has no category', () => {
    const html = render({ category: null });

    expect(html).toContain('Não identificado');
    expect(html).not.toContain('Estética automotiva');
  });
});
