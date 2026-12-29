import { LeadStage, PrismaClient, type Channel, type Prisma } from '@prisma/client';

import { hashPassword } from '../../../lib/password';
import { account, companies, password, roles, type CompanyKey, type RoleKey } from './personas';

const day = 864e5;

/**
 * One row per company of the funnel: name, stage and days since it entered it.
 * Every stage of the schema must appear, including the two legacy ones.
 */
const funnel: [string, LeadStage, number][] = [
  ['Cantina Bela Vista', 'CONTACTED', 0.2],
  ['Clínica Sorriso Pleno', 'CONTACTED', 6],
  ['Studio Pilates Leme', 'NEW', 12],
  ['Barbearia do Porto', 'IN_CONVERSATION', 1],
  ['Pizzaria Forno Alto', 'INTEREST', 4],
  ['Restaurante Sabor da Terra e do Mar com um Nome Bem Comprido', 'QUALIFIED', 2],
  ['Padaria Santa Rosa', 'PROPOSAL', 3],
  ['Pet Shop Amigo Fiel', 'MEETING', 1],
  ['Ótica Visão Clara', 'FOLLOW_UP', 2],
  ['Academia Corpo Ativo', 'FOLLOW_UP', 9],
  ['Doceria Mel & Canela', 'WON', 0.3],
  ['Escola de Idiomas Horizonte', 'WON', 16],
  ['Lavanderia Água Limpa', 'NO_RESPONSE', 8],
  ['Imobiliária Costa Azul', 'DISCARDED', 1]
];
const channels: Channel[] = ['WHATSAPP', 'PHONE', 'INSTAGRAM', 'EMAIL'];

/** Company names are unique per company, so a leak between them shows up on screen. */
export function leadName(company: CompanyKey, index: number) {
  const suffix = { arvello: '', aurora: ' Aurora', horizonte: ' Horizonte', nova: ' Nova', estreia: ' Estreia' }[company];
  return `${funnel[index][0]}${suffix}`;
}

async function seedCompany(db: PrismaClient, key: CompanyKey, passwordHash: string, now: number) {
  const company = companies[key];
  const organizationId = company.id;
  const ago = (days: number) => new Date(now - days * day);
  const data = {
    name: company.name, niche: company.niche, offering: company.niche && `Serviços de ${company.niche.toLowerCase()}`,
    audience: company.niche && 'Restaurantes, clínicas e lojas', cities: company.city ? [company.city] : [],
    onboardedAt: company.onboarded ? ago(60) : null, startingCapital: 20000, monthlyProfit: 6500, existingClients: 4
  };
  // The migrations already create the original company.
  await db.organization.upsert({ where: { id: organizationId }, create: { id: organizationId, inviteToken: `${key}-convite`, ...data }, update: { inviteToken: `${key}-convite`, ...data } });

  const people = {} as Record<RoleKey, string>;
  for (const role of Object.keys(roles) as RoleKey[]) {
    const person = account(`${key}.${role}`);
    people[role] = person.id;
    await db.memberProfile.create({
      data: { id: person.id, organizationId, name: person.name, email: person.email, role: roles[role], credential: { create: { email: person.email, passwordHash } } }
    });
  }
  if (!company.onboarded) return;

  // No background research or agent action may start while screens are open.
  const settingsId = key === 'arvello' ? 'team' : organizationId;
  await db.agentAutomationSettings.upsert({ where: { id: settingsId }, create: { id: settingsId, paused: true, prospectingEnabled: false }, update: { paused: true, prospectingEnabled: false } });

  const services: Prisma.ServiceCatalogItemGetPayload<object>[] = [];
  for (const [name, price, billingType] of [['Site institucional', 3500, 'ONE_TIME'], ['Atendimento por WhatsApp', 890, 'MONTHLY'], ['Gestão de anúncios', 1500, 'MONTHLY']] as const) {
    services.push(await db.serviceCatalogItem.create({ data: { organizationId, name, price, billingType, scope: 'Escopo de demonstração', deliverables: 'Entrega em 15 dias' } }));
  }

  const actors = Object.values(people);
  for (const [index, [, stage, age]] of funnel.entries()) {
    const actorId = actors[index % actors.length];
    const won = stage === 'WON';
    const lead = await db.lead.create({
      data: {
        organizationId, osmId: `demo/${index}`, name: leadName(key, index), stage, stageEnteredAt: ago(age), lastMeaningfulInteractionAt: ago(age),
        phone: index % 5 ? `(21) 9${8000 + index}-10${10 + index}` : null,
        whatsapp: index % 3 ? null : `https://wa.me/55219800010${10 + index}`,
        website: index % 2 ? 'https://example.com' : null,
        instagram: index % 4 ? null : 'https://www.instagram.com/exemplo/',
        address: `Rua das Flores, ${100 + index}, Centro, ${company.city}`,
        category: ['restaurant', 'clinic', 'gym', 'barber'][index % 4],
        meetingAt: stage === 'MEETING' ? new Date(now + 2 * day) : null,
        saleValue: won ? 3500 : null, mrr: won ? 890 : null, wonAt: won ? ago(age) : null, wonById: won ? actorId : null,
        discardedAt: stage === 'DISCARDED' ? ago(age) : null,
        activities: { create: { actorId, type: 'CONTACT', channel: channels[index % channels.length], note: 'Primeira abordagem de demonstração.', createdAt: ago(age + 1) } },
        stageHistory: stage === 'CONTACTED' ? undefined : { create: { actorId, fromStage: 'CONTACTED', toStage: stage, createdAt: ago(age) } }
      }
    });
    if (won) {
      await db.saleEvent.create({ data: { leadId: lead.id, actorId, saleValue: 3500, mrr: 890, occurredAt: ago(age), lineItems: { create: { serviceId: services[0].id, serviceName: services[0].name, price: 3500, billingType: 'ONE_TIME' } } } });
    }
    if (stage === 'FOLLOW_UP') {
      // One return overdue and one still to come.
      await db.followUp.create({ data: { leadId: lead.id, ownerId: actorId, note: 'Retomar a conversa', dueDate: new Date(now + (age > 5 ? -3 : 2) * day), returnStage: 'CONTACTED' } });
    }
    if (index % 4 === 1 && !won && stage !== 'DISCARDED') {
      await db.crmTask.create({ data: { leadId: lead.id, title: 'Enviar material pelo WhatsApp', type: 'WHATSAPP', priority: index === 1 ? 'HIGH' : 'NORMAL', dueDate: new Date(now + (index - 5) * day), assigneeId: actorId, createdById: people.dono, updatedById: people.dono } });
    }
  }

  // Periods start at midnight in Brasília (03:00 UTC).
  const local = new Date(now - 3 * 36e5);
  const [year, month, date] = [local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate()];
  const monday = date - ((local.getUTCDay() + 6) % 7);
  const midnight = (m: number, d: number) => new Date(Date.UTC(year, m, d, 3));
  const targets = { approachesTarget: 30, interestsTarget: 10, meetingsTarget: 4, proposalsSentTarget: 5, salesTarget: 3, revenueTarget: 12000, mrrTarget: 3000, followUpsCompletedTarget: 8, conversionRateTarget: 10 };
  await db.goal.create({ data: { organizationId, ownerId: '__team__', periodKind: 'WEEKLY', periodStart: midnight(month, monday), periodEnd: midnight(month, monday + 7), ...targets } });
  await db.goal.create({
    data: {
      organizationId, ownerId: '__team__', periodKind: 'MONTHLY', periodStart: midnight(month, 1), periodEnd: midnight(month + 1, 1), ...targets,
      customGoals: [{ id: 'videos', name: 'Vídeos publicados', target: 12, current: 5, icon: 'star', group: 'other', source: 'manual', origin: 'manual' }]
    }
  });
}

export async function seed(url: string) {
  const missing = Object.values(LeadStage).filter((stage) => !funnel.some((row) => row[1] === stage));
  if (missing.length) throw new Error(`Dados fictícios sem empresa na etapa: ${missing.join(', ')}`);

  const db = new PrismaClient({ datasources: { db: { url } } });
  try {
    const passwordHash = await hashPassword(password);
    const now = Date.now();
    for (const key of Object.keys(companies) as CompanyKey[]) await seedCompany(db, key, passwordHash, now);
  } finally {
    await db.$disconnect();
  }
}
