import { beforeEach, describe, expect, test, vi } from 'vitest';

const db = vi.hoisted(() => ({
  agentAutomationSettings: { findUnique: vi.fn(), upsert: vi.fn() },
  organization: { update: vi.fn() }
}));
vi.mock('@/lib/db', () => ({ prisma: db }));

import { parseMoney, formatMoneyField } from '../../lib/company-fields';
import { companyUpdateSchema, updateCompanyProfile } from '../../lib/onboarding';

describe('editing the company', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    db.agentAutomationSettings.findUnique.mockResolvedValue({ prospectingNiches: ['barbearia'], prospectingDailyLimit: 10, darwinPreferences: { cities: [], require: ['whatsapp'] } });
  });

  test('saving only the numbers leaves the daily search alone', async () => {
    await updateCompanyProfile({ startingCapital: 5000, existingClients: 3 }, 'ana');

    expect(db.agentAutomationSettings.upsert).not.toHaveBeenCalled();
    expect(db.organization.update.mock.calls[0][0].data).toEqual({ startingCapital: 5000, existingClients: 3 });
  });

  test('changes only the search field that changed and keeps what Darwin learned', async () => {
    await updateCompanyProfile({ targets: ['barbearia'], prospectsPerDay: 10, cities: [{ city: 'Niterói', state: 'RJ' }] }, 'ana');

    const { update } = db.agentAutomationSettings.upsert.mock.calls[0][0];
    expect(update).toEqual({ darwinPreferences: { cities: [{ city: 'Niterói', state: 'RJ' }], require: ['whatsapp'], history: [] }, updatedBy: 'ana' });
  });

  test('accepts empty optional answers and reads Brazilian money', () => {
    expect(companyUpdateSchema.safeParse({ name: 'Acme', niche: '', offering: '', targets: [], startingCapital: null }).success).toBe(true);
    expect(parseMoney('1.500,50')).toBe(1500.5);
    expect(parseMoney(formatMoneyField(1234.5))).toBe(1234.5);
    expect(parseMoney('')).toBeNull();
  });
});
