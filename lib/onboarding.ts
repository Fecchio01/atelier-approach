import { z } from 'zod';

import { prisma } from './db';
import { currentOrganizationId } from './tenant';

const money = z.number().min(0).max(1_000_000_000).nullable();

export const companySchema = z.object({
  name: z.string().trim().min(2).max(80),
  niche: z.string().trim().min(2).max(120),
  offering: z.string().trim().min(5).max(600),
  targets: z.array(z.string().trim().min(2).max(60)).min(1).max(5),
  cities: z.array(z.object({ city: z.string().trim().min(2).max(60), state: z.string().trim().length(2).toUpperCase() })).max(10),
  startingCapital: money,
  monthlyProfit: money,
  prospectsPerDay: z.number().int().min(1).max(20),
  existingClients: z.number().int().min(0).max(1_000_000).nullable()
});

export type CompanyAnswers = z.infer<typeof companySchema>;

/** Saves the answers and leaves Darwin already set to search what this company sells to. */
export async function saveCompanyProfile(answers: CompanyAnswers, updatedBy: string) {
  const id = await currentOrganizationId();
  const { targets, cities, ...profile } = answers;
  const automation = {
    prospectingNiches: targets,
    prospectingDailyLimit: answers.prospectsPerDay,
    prospectingEnabled: true,
    paused: false,
    darwinPreferences: { cities, require: [], history: [] },
    updatedBy
  };
  // The scoping layer turns the 'team' id into this company's own settings row.
  await prisma.agentAutomationSettings.upsert({ where: { id: 'team' }, create: { id: 'team', ...automation }, update: automation });
  await prisma.organization.update({
    where: { id },
    data: { ...profile, audience: targets.join(', '), cities: cities.map(({ city, state }) => `${city} - ${state}`), onboardedAt: new Date() }
  });
}
