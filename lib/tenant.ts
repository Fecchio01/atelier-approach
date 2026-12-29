import { AsyncLocalStorage } from 'node:async_hooks';

/** The company that existed before companies were separated. Its rows are the column default. */
export const PRIMARY_ORGANIZATION_ID = 'arvello';

// One per process: outside production the Prisma client is shared between bundles, so a second copy
// of this file must read the company from the same place, or background work finds none.
const shared = globalThis as unknown as { organizationOverride?: AsyncLocalStorage<string> };
const override = shared.organizationOverride ??= new AsyncLocalStorage<string>();

/** For work without a signed-in person: cron jobs, workflows, webhooks and sign-up. */
export function runAsOrganization<T>(organizationId: string, work: () => Promise<T>): Promise<T> {
  // `await` inside the context: Prisma queries only start when awaited.
  return override.run(organizationId, async () => await work());
}

/** Fails closed: without a company there is no query, so data never leaks across companies. */
export async function currentOrganizationId(): Promise<string> {
  const forced = override.getStore();
  if (forced) return forced;
  const { auth } = await import('./auth');
  const session = await auth();
  if (session?.user?.organizationId) return session.user.organizationId;
  throw new Error('No company in this context.');
}

export async function isPrimaryOrganization() {
  return await currentOrganizationId() === PRIMARY_ORGANIZATION_ID;
}
