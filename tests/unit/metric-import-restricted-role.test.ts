import { PrismaClient } from '@prisma/client';
import { describe, expect, test, vi } from 'vitest';

// Runs only against a database built by `prisma migrate deploy`, connected as the application
// role: RESTRICTED_DATABASE_URL=postgresql://atelier_app@HOST/DB?schema=atelier
// `db push` as a superuser has neither the check constraints nor the grants of the migrations.
const url = vi.hoisted(() => {
  const restricted = process.env.RESTRICTED_DATABASE_URL;
  if (restricted) process.env.DATABASE_URL = restricted;
  return restricted;
});

vi.mock('@/lib/auth', () => ({ getCurrentUser: async () => ({ id: 'ana' }) }));
vi.mock('next/cache', () => ({ revalidatePath: vi.fn() }));

import { closeGoalCycle, saveMonthlyGoal } from '../../app/(app)/metas/actions';
import { initialGoalActionState } from '../../app/(app)/metas/goal-form-state';
import { createMetricImport, deleteMetricImport, getImportedMetricTotalsForExactRange, listMetricImports } from '../../lib/metric-imports';

describe.skipIf(!url)('import and cycle flow with the restricted role', () => {
  test('imports proposals, closes both cycles, imports again, changes the start day and removes a batch', async () => {
    const who = await new PrismaClient({ datasources: { db: { url } } }).$queryRaw<Array<{ current_user: string }>>`SELECT current_user::text`;
    expect(who[0].current_user).toBe('atelier_app');
    for (const batch of await listMetricImports()) await deleteMetricImport(batch.id);

    const now = new Date();
    const period = { periodStart: new Date(now.getTime() - 2 * 86_400_000), periodEnd: new Date(now.getTime() + 2 * 86_400_000) };
    const importProposals = (value: number) => createMetricImport({
      fileName: 'resultado.pdf', ...period, actorId: 'ana', confirmAdditional: true,
      rows: [{ metricKey: 'proposalsSent', customGoalId: null, label: 'Propostas enviadas', unit: null, value }]
    });

    await importProposals(4);
    await expect(closeGoalCycle('WEEKLY')).resolves.toMatchObject({ status: 'saved' });
    await expect(closeGoalCycle('MONTHLY')).resolves.toMatchObject({ status: 'saved' });
    const second = await importProposals(2);
    await expect(getImportedMetricTotalsForExactRange(second.batch.periodStart, second.batch.periodEnd))
      .resolves.toMatchObject({ totals: { proposalsSent: 2 } });

    const form = new FormData();
    form.set('monthlyStartDay', String((now.getUTCDate() % 28) + 1));
    await expect(saveMonthlyGoal(initialGoalActionState, form)).resolves.toMatchObject({ status: 'saved' });

    expect(await deleteMetricImport(second.batch.id)).toBe(true);
  });
});
