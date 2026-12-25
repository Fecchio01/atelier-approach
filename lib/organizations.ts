import { prisma } from './db';
import { currentOrganizationId, PRIMARY_ORGANIZATION_ID, runAsOrganization } from './tenant';

export async function getCurrentOrganization() {
  const id = await currentOrganizationId();
  return prisma.organization.findUnique({ where: { id } });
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

/** Runs a scheduled job once per company. One company failing does not stop the others. */
export async function forEachOrganization<T>(work: (organizationId: string) => Promise<T>): Promise<T[]> {
  const ids = await listActiveOrganizationIds();
  const results: T[] = [];
  let failure: unknown;
  for (const id of ids) {
    try {
      results.push(await runAsOrganization(id, () => work(id)));
    } catch (error) {
      console.error('[organizations] Scheduled work failed', { organizationId: id, error });
      failure = error;
    }
  }
  if (!results.length && failure) throw failure;
  return results;
}
