import { prisma } from './db';
import { currentOrganizationId, PRIMARY_ORGANIZATION_ID, runAsOrganization } from './tenant';
import { withTimeout } from './with-timeout';

export async function getCurrentOrganization() {
  const id = await currentOrganizationId();
  // The logo is heavy and only the brand needs it (lib/company-brand.ts).
  return prisma.organization.findUnique({ where: { id }, omit: { logo: true } });
}

/** Companies that finished setting up, for the scheduled jobs. */
export async function listActiveOrganizationIds(): Promise<string[]> {
  try {
    const organizations = await prisma.organization.findMany({ where: { onboardedAt: { not: null } }, select: { id: true }, orderBy: { createdAt: 'asc' } });
    return organizations.length ? organizations.map(({ id }) => id) : [PRIMARY_ORGANIZATION_ID];
  } catch (error) {
    // Never widens access: without the list only the original company is processed.
    console.error('[organizations] Could not list companies', error);
    return [PRIMARY_ORGANIZATION_ID];
  }
}

/**
 * Runs a scheduled job once per company. One company failing, or taking longer than `timeoutMs`,
 * does not stop the others. The results keep the order of the companies.
 */
export async function forEachOrganization<T>(
  work: (organizationId: string) => Promise<T>,
  { concurrency = 1, timeoutMs }: { concurrency?: number; timeoutMs?: number } = {}
): Promise<T[]> {
  const ids = await listActiveOrganizationIds();
  const results = new Map<string, T>();
  let failure: unknown;
  const waiting = [...ids];
  await Promise.all(Array.from({ length: Math.min(concurrency, ids.length) }, async () => {
    for (let id = waiting.shift(); id !== undefined; id = waiting.shift()) {
      const organizationId = id;
      try {
        const running = runAsOrganization(organizationId, () => work(organizationId));
        results.set(organizationId, await (timeoutMs ? withTimeout(running, timeoutMs, 'A empresa excedeu o tempo limite desta execução.') : running));
      } catch (error) {
        console.error('[organizations] Scheduled work failed', { organizationId, error });
        failure = error;
      }
    }
  }));
  if (!results.size && failure) throw failure;
  return ids.filter((id) => results.has(id)).map((id) => results.get(id)!);
}
