import type { Prisma } from '@prisma/client';
import { z } from 'zod';

import { normalizePublishedPhone, toWhatsAppHref } from './contact-links';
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

/** Where customers write from a proposal: kept as +55…, and empty clears it. */
const whatsapp = z.string().trim().max(40).transform((value, context) => {
  if (!value) return null;
  const phone = normalizePublishedPhone(value);
  if (phone && toWhatsAppHref(phone)) return phone;
  context.addIssue({ code: 'custom', message: 'whatsapp' });
  return z.NEVER;
});

/** Later edits: only what is sent changes, and nothing but the name is mandatory. */
export const companyUpdateSchema = z.object({
  name: z.string().trim().min(2).max(80),
  niche: z.string().trim().max(120),
  offering: z.string().trim().max(600),
  targets: z.array(z.string().trim().min(2).max(60)).max(5),
  cities: companySchema.shape.cities,
  startingCapital: money,
  monthlyProfit: money,
  prospectsPerDay: z.number().int().min(1).max(20),
  existingClients: companySchema.shape.existingClients,
  whatsapp: whatsapp.nullable()
}).partial();

export type CompanyUpdate = z.infer<typeof companyUpdateSchema>;

/**
 * Unlike onboarding, this never switches the daily search on or clears what Darwin learned:
 * the search settings are touched only for the search fields that really changed.
 */
export async function updateCompanyProfile(changes: CompanyUpdate, updatedBy: string) {
  const id = await currentOrganizationId();
  const { targets, cities, ...profile } = changes;
  const current = await prisma.agentAutomationSettings.findUnique({ where: { id: 'team' } });
  const preferences = (current?.darwinPreferences ?? {}) as { cities?: unknown; require?: unknown; history?: unknown };
  const same = (left: unknown, right: unknown) => JSON.stringify(left) === JSON.stringify(right);
  const search = {
    ...(targets?.length && !same(targets, current?.prospectingNiches) ? { prospectingNiches: targets } : {}),
    ...(changes.prospectsPerDay !== undefined && changes.prospectsPerDay !== current?.prospectingDailyLimit ? { prospectingDailyLimit: changes.prospectsPerDay } : {}),
    ...(cities && !same(cities, preferences.cities ?? []) ? { darwinPreferences: { require: [], history: [], ...preferences, cities } as Prisma.InputJsonValue } : {})
  };
  if (Object.keys(search).length) {
    await prisma.agentAutomationSettings.upsert({ where: { id: 'team' }, create: { id: 'team', ...search, updatedBy }, update: { ...search, updatedBy } });
  }
  await prisma.organization.update({
    where: { id },
    data: {
      ...profile,
      ...(targets ? { audience: targets.join(', ') } : {}),
      ...(cities ? { cities: cities.map(({ city, state }) => `${city} - ${state}`) } : {})
    }
  });
}
