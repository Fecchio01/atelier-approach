import { randomUUID } from 'node:crypto';
import { z } from 'zod';

import { normalizePublishedPhone, phoneToWhatsAppHref, toWhatsAppHref } from './contact-links';
import { createHumanCrmActor } from './crm/actor';
import { executeCrmCommand, withCrmActivityActor } from './crm/commands';
import { prisma } from './db';
import { currentOrganizationId } from './tenant';

const text = z.string().trim().max(300).optional().transform((value) => value || null);
const amount = z.number().min(0).max(1_000_000_000).nullable().optional();

export const clientSchema = z.object({
  name: z.string().trim().min(2).max(160),
  phone: text, whatsapp: text, instagram: text, website: text, address: text, category: text,
  /** Present when the company came from the research. */
  osmId: z.string().trim().max(200).optional(),
  latitude: z.number().nullable().optional(),
  longitude: z.number().nullable().optional(),
  saleValue: amount,
  mrr: amount,
  since: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).nullable().optional()
});

export type ClientInput = z.infer<typeof clientSchema>;

/**
 * Registers a company that is already a client. It is not a new sale: no sale event is created, and
 * without a "client since" date it stays out of every period's results.
 */
export async function registerClient(input: ClientInput, userId: string) {
  const organizationId = await currentOrganizationId();
  const osmId = input.osmId || `manual:${randomUUID()}`;
  const now = new Date();
  const wonAt = input.since ? new Date(`${input.since}T12:00:00-03:00`) : null;
  const contacts = {
    phone: normalizePublishedPhone(input.phone),
    whatsapp: toWhatsAppHref(input.whatsapp) ?? phoneToWhatsAppHref(input.whatsapp ?? input.phone),
    instagram: input.instagram,
    website: input.website,
    address: input.address,
    category: input.category
  };
  const sale = { saleValue: input.saleValue ?? 0, mrr: input.mrr ?? 0, wonAt, wonById: userId };

  return executeCrmCommand(prisma, createHumanCrmActor(userId), async (tx, actor) => {
    const existing = await tx.lead.findUnique({ where: { organizationId_osmId: { organizationId, osmId } }, select: { id: true, stage: true, version: true } });
    if (existing?.stage === 'WON') return { status: 'already' as const, id: existing.id };

    const lead = existing
      ? await tx.lead.update({
        where: { id: existing.id, version: existing.version },
        data: {
          ...Object.fromEntries(Object.entries(contacts).filter(([, value]) => value)),
          ...sale, stage: 'WON', stageEnteredAt: now, discardedAt: null, postFollowUpAt: null, version: { increment: 1 }
        }
      })
      : await tx.lead.create({
        data: { osmId, name: input.name, ...contacts, ...sale, latitude: input.latitude ?? null, longitude: input.longitude ?? null, stage: 'WON' }
      });

    if (existing) {
      await tx.stageHistory.create({ data: { leadId: lead.id, actorId: actor.id, fromStage: existing.stage, toStage: 'WON' } });
      await tx.followUp.updateMany({ where: { leadId: lead.id, state: 'PENDING' }, data: { state: 'CANCELLED', cancelledAt: now, cancelledById: actor.id } });
    }
    await tx.activity.create({ data: withCrmActivityActor(actor, { leadId: lead.id, type: 'STAGE_CHANGE', note: 'Cadastrado como cliente que a empresa já tinha.' }) });
    return { status: 'saved' as const, id: lead.id };
  });
}
