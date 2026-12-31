import { prisma } from './db';
import { getCurrentOrganization } from './organizations';

export type CompanyFormValues = {
  name: string; niche: string; offering: string; targets: string[]; cities: { city: string; state: string }[];
  startingCapital: number | null; monthlyProfit: number | null; prospectsPerDay: number; existingClients: number | null; whatsapp?: string;
};

/** What the company form starts with. Search fields come from the search settings, which also change elsewhere. */
export async function getCompanyFormValues(): Promise<CompanyFormValues | null> {
  const [organization, automation] = await Promise.all([
    getCurrentOrganization(),
    prisma.agentAutomationSettings.findUnique({ where: { id: 'team' } })
  ]);
  if (!organization) return null;
  const preferences = (automation?.darwinPreferences ?? {}) as { cities?: { city: string; state: string }[] };
  return {
    name: organization.name,
    niche: organization.niche ?? '',
    offering: organization.offering ?? '',
    targets: automation?.prospectingNiches ?? [],
    cities: preferences.cities ?? [],
    startingCapital: organization.startingCapital === null ? null : Number(organization.startingCapital),
    monthlyProfit: organization.monthlyProfit === null ? null : Number(organization.monthlyProfit),
    prospectsPerDay: automation?.prospectingDailyLimit ?? organization.prospectsPerDay,
    existingClients: organization.existingClients,
    whatsapp: organization.whatsapp ?? ''
  };
}
