import { beforeEach, describe, expect, test, vi } from 'vitest';

const tx = vi.hoisted(() => ({
  lead: { findUnique: vi.fn(), create: vi.fn(), update: vi.fn() },
  stageHistory: { create: vi.fn() }, followUp: { updateMany: vi.fn() }, activity: { create: vi.fn() }
}));
vi.mock('@/lib/db', () => ({ prisma: { $transaction: (work: (client: typeof tx) => unknown) => work(tx) } }));

import { clientSchema, registerClient } from '../../lib/clients';

describe('registering an existing client', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    tx.lead.create.mockResolvedValue({ id: 'new' });
    tx.lead.update.mockResolvedValue({ id: 'old' });
  });

  test('a typed client is won without a sale date, so no period counts it', async () => {
    tx.lead.findUnique.mockResolvedValue(null);
    await registerClient(clientSchema.parse({ name: 'Padaria Sol', mrr: 200 }), 'ana');

    const { data } = tx.lead.create.mock.calls[0][0];
    expect(data).toMatchObject({ name: 'Padaria Sol', stage: 'WON', mrr: 200, saleValue: 0, wonAt: null });
    expect(data.osmId).toMatch(/^manual:/);
  });

  test('a company already in the funnel becomes a client and keeps its contacts', async () => {
    tx.lead.findUnique.mockResolvedValue({ id: 'old', stage: 'CONTACTED', version: 2 });
    await registerClient(clientSchema.parse({ name: 'Padaria Sol', osmId: 'overture:1' }), 'ana');

    const { data } = tx.lead.update.mock.calls[0][0];
    expect(data.stage).toBe('WON');
    expect(data).not.toHaveProperty('phone');
    expect(tx.followUp.updateMany).toHaveBeenCalled();
  });

  test('does not register the same client twice', async () => {
    tx.lead.findUnique.mockResolvedValue({ id: 'old', stage: 'WON', version: 2 });
    await expect(registerClient(clientSchema.parse({ name: 'Padaria Sol', osmId: 'overture:1' }), 'ana')).resolves.toEqual({ status: 'already', id: 'old' });
    expect(tx.lead.create).not.toHaveBeenCalled();
  });
});
