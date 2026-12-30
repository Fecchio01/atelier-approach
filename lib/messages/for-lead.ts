import { prisma } from '@/lib/db';
import { displayCompanyName } from '@/lib/display-name';
import { currentOrganizationId } from '@/lib/tenant';

import { cityFromAddress, fillMessage, nicheForMessage, templatesForNiche, type MessageValues } from './fill';
import { listMessageTemplates } from './templates';

/** What fills the fields for one company of the funnel. Null when it is not of the current company. */
export async function messageValues(leadId: string, writer: string | null | undefined) {
  const [lead, organization] = await Promise.all([
    prisma.lead.findUnique({ where: { id: leadId }, select: { name: true, category: true, address: true } }),
    prisma.organization.findUnique({ where: { id: await currentOrganizationId() }, select: { name: true, cities: true } })
  ]);
  if (!lead) return null;
  const values: MessageValues = {
    empresa: lead.name?.trim() ? displayCompanyName(lead.name) : '',
    nicho: nicheForMessage(lead.category),
    cidade: cityFromAddress(lead.address, organization?.cities),
    // A profile made from the login alone carries the e-mail as its name.
    'seu nome': writer?.includes('@') ? '' : writer ?? '',
    'sua empresa': organization?.name ?? ''
  };
  return { values, category: lead.category };
}

/** The messages that fit this company, already filled in. */
export async function messagesForLead(leadId: string, writer: string | null | undefined) {
  const found = await messageValues(leadId, writer);
  if (!found) return null;
  const active = (await listMessageTemplates()).filter(({ archived }) => !archived);
  return templatesForNiche(active, found.category)
    .map(({ id, title, niche, body }) => ({ id, title, niche, text: fillMessage(body, found.values) }));
}
