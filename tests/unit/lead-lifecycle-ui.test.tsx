import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeEach, describe, expect, test, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ user: vi.fn(), deleteMany: vi.fn(), refresh: vi.fn() }));
vi.mock('next/navigation', () => ({ useRouter: () => ({ refresh: mocks.refresh }) }));
vi.mock('../../lib/auth', () => ({ getCurrentUser: mocks.user }));
// No discards to remember in this scenario.
vi.mock('../../lib/db', () => {
  const prisma = { lead: { deleteMany: mocks.deleteMany }, activity: { findMany: async () => [] }, $transaction: async (work: (tx: unknown) => unknown): Promise<unknown> => work(prisma) };
  return { prisma };
});
vi.mock('@phosphor-icons/react', () => ({
  ArrowSquareOutIcon: () => null, CheckIcon: () => null, DotsThreeIcon: () => null, FunnelSimpleIcon: () => null, FileTextIcon: () => null, GlobeIcon: () => null, XIcon: () => null, CircleNotchIcon: () => null,
  InstagramLogoIcon: () => null, MapPinIcon: () => null, PhoneIcon: () => null,
  StorefrontIcon: () => null, TrashIcon: () => null, WhatsappLogoIcon: () => null
}));

import { KanbanBoard, type CrmLead } from '../../components/kanban-board';
import { EmptyTrashConfirmation } from '../../components/kanban-board';
import { DELETE } from '../../app/api/leads/trash/route';

const lead: CrmLead = {
  id: 'crm-lead', name: 'Oficina do Vale', osmId: 'node/42', phone: null, website: null,
  instagram: null, whatsapp: null, address: null, category: null, latitude: null,
  longitude: null, stage: 'FOLLOW_UP', saleValue: null, mrr: null, activities: [], followUps: [],
  followUpOriginStage: 'IN_CONVERSATION', stageEnteredAt: '2026-10-01T10:00:00.000Z', postFollowUpAt: null, discardedAt: null
};

function renderBoard(leads: CrmLead[], focusedLeadId?: string) {
  vi.stubGlobal('React', React);
  return renderToStaticMarkup(React.createElement(KanbanBoard, { leads, focusedLeadId, services: [], followUpDelayDays: 2 }));
}

describe('CRM lifecycle UI and empty-trash API without database', () => {
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.user.mockResolvedValue({ id: 'member-1' });
    mocks.deleteMany.mockResolvedValue({ count: 2 });
  });
  afterEach(() => vi.unstubAllGlobals());

  test('shows a localized follow-up origin on its card and detail, but does not infer a legacy origin', () => {
    expect(renderBoard([lead])).toContain('Veio de Em conversa');
    expect(renderBoard([{ ...lead, followUpOriginStage: null }])).not.toContain('Veio de');
    expect(renderBoard([lead], lead.id)).toContain('Veio de Em conversa');
  });

  test('shows the empty-trash entry point only while discarded leads exist', () => {
    expect(renderBoard([lead])).not.toContain('Esvaziar lixeira');
    expect(renderBoard([{ ...lead, id: 'discarded', stage: 'DISCARDED', followUpOriginStage: null }])).toContain('Esvaziar lixeira');
  });

  test('keeps filtering, sorting and the three views within reach of the board', () => {
    const html = renderBoard([lead]);
    expect(html).toContain('aria-label="Filtrar e ordenar"');
    expect(html).toContain('aria-haspopup="menu"');
    expect(html).toContain('aria-label="Visões do funil"');
    expect(html).toContain('role="tab"');
    expect(html).toContain('Ações');
  });

  test('says on each card what is next, what it is worth, who answers for it and for how long', () => {
    const empty = renderBoard([lead]);
    expect(empty).toContain('Sem próxima ação');
    // Only what is there: the one empty fact worth a line is the missing next action.
    expect(empty).not.toMatch(/Sem valor|Sem responsável/);
    expect(empty).toContain('dias na etapa');
    expect(empty).toContain('aria-label="Opções de Oficina do Vale"');

    const full = renderToStaticMarkup(React.createElement(KanbanBoard, {
      services: [], followUpDelayDays: 2, members: [{ id: 'ana', name: 'Ana Lima' }],
      leads: [{ ...lead, nextAction: { label: 'Enviar material', at: '2027-01-10T12:00:00.000Z', ownerId: 'ana' }, cardValue: { saleValue: '3500', mrr: '890' } }]
    }));
    expect(full).toContain('Enviar material');
    expect(full).toContain('R$ 3.500 + R$ 890/mês');
    expect(full).toContain('Ana Lima');
  });

  test('confirmation clearly states that emptying the trash is permanent', () => {
    const html = renderToStaticMarkup(React.createElement(EmptyTrashConfirmation, {
      count: 2, busy: false, error: null, onCancel: () => {}, onConfirm: () => {}
    }));
    expect(html).toContain('role="alertdialog"');
    expect(html).toContain('exclui permanentemente');
    expect(html).toContain('Não pode ser desfeita');
    expect(html).toContain('Confirmar exclusão permanente');
  });

  test('requires a member and independently limits trash deletion to discarded leads', async () => {
    mocks.user.mockResolvedValueOnce(null);
    expect((await DELETE()).status).toBe(401);
    expect(mocks.deleteMany).not.toHaveBeenCalled();

    const response = await DELETE();
    expect(response.status).toBe(200);
    expect(await response.json()).toEqual({ deletedCount: 2 });
    expect(mocks.deleteMany).toHaveBeenCalledWith({ where: { stage: 'DISCARDED' } });
  });
});
