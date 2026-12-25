import { unscopedPrisma } from './db';
import { PRIMARY_ORGANIZATION_ID } from './tenant';

/** Workflows only receive a record id; these find which company it belongs to. */
export async function organizationOfCampaign(id: string) {
  const row = await unscopedPrisma.researchCampaign.findUnique({ where: { id }, select: { organizationId: true } });
  return row?.organizationId ?? PRIMARY_ORGANIZATION_ID;
}

export async function organizationOfAgentRun(id: string) {
  const row = await unscopedPrisma.agentRun.findUnique({ where: { id }, select: { lead: { select: { organizationId: true } } } });
  return row?.lead?.organizationId ?? PRIMARY_ORGANIZATION_ID;
}
