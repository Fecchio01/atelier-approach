import { currentOrganizationId } from '@/lib/tenant';
import { Channel, Prisma } from '@prisma/client';

import { getCurrentUser } from '../../../lib/auth';
import { prisma } from '../../../lib/db';
import { normalizePublishedPhone, phoneToWhatsAppHref, toWhatsAppHref } from '../../../lib/contact-links';
import { createHumanCrmActor } from '../../../lib/crm/actor';
import { executeCrmCommand, withCrmActivityActor } from '../../../lib/crm/commands';

type BusinessInput = {
  osmId?: unknown;
  name?: unknown;
  phone?: unknown;
  website?: unknown;
  instagram?: unknown;
  whatsapp?: unknown;
  address?: unknown;
  category?: unknown;
  latitude?: unknown;
  longitude?: unknown;
};

function optionalText(value: unknown) {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return Response.json({ error: 'Não autorizado.' }, { status: 401 });

  let body: { business?: BusinessInput; channel?: unknown; note?: unknown; requestId?: unknown };
  try {
    body = await request.json();
  } catch {
    return Response.json({ error: 'Dados da abordagem inválidos.' }, { status: 400 });
  }

  const business = body.business;
  const osmId = optionalText(business?.osmId);
  const name = optionalText(business?.name);
  const note = optionalText(body.note) ?? 'Abordagem iniciada a partir da pesquisa.';
  const requestId = optionalText(body.requestId);
  if (requestId && !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(requestId)) {
    return Response.json({ error: 'Identificador da abordagem inválido.' }, { status: 400 });
  }
  const effectKey = requestId ? `research-contact:${user.id}:${osmId}:${requestId}` : undefined;
  const channel = typeof body.channel === 'string' && Object.values(Channel).includes(body.channel as Channel)
    ? body.channel as Channel
    : null;

  if (!osmId || !name || !channel) {
    return Response.json({ error: 'Informe prospect e canal da abordagem.' }, { status: 400 });
  }

  try {
    const lead = await executeCrmCommand(prisma, createHumanCrmActor(user.id), async (tx, actor) => {
      const createdLead = await tx.lead.create({
        data: {
          osmId,
          name,
          phone: normalizePublishedPhone(optionalText(business?.phone)),
          website: optionalText(business?.website),
          instagram: optionalText(business?.instagram),
          whatsapp: toWhatsAppHref(optionalText(business?.whatsapp))
            ?? phoneToWhatsAppHref(optionalText(business?.phone)),
          address: optionalText(business?.address),
          category: optionalText(business?.category),
          latitude: typeof business?.latitude === 'number' ? business.latitude : null,
          longitude: typeof business?.longitude === 'number' ? business.longitude : null,
          syncedAt: new Date(),
          stage: 'CONTACTED',
          lastMeaningfulInteractionAt: new Date()
        }
      });
      await tx.activity.create({
        data: withCrmActivityActor(actor, { leadId: createdLead.id, type: 'CONTACT', channel, note, effectKey })
      });
      await tx.stageHistory.create({
        data: { leadId: createdLead.id, actorId: actor.id, fromStage: 'NEW', toStage: 'CONTACTED' }
      });
      return createdLead;
    });
    return Response.json({ lead }, { status: 201 });
  } catch (error) {
    if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === 'P2002') {
      if (effectKey) {
        const alreadyRecorded = await prisma.activity.findUnique({ where: { effectKey }, select: { leadId: true, actorId: true } });
        if (alreadyRecorded && alreadyRecorded.actorId === user.id) {
          const lead = await prisma.lead.findUnique({ where: { id: alreadyRecorded.leadId, osmId } });
          if (lead) return Response.json({ lead, alreadyInCrm: true }, { status: 200 });
        }
      }
      const existingLead = await prisma.lead.findUnique({ where: { organizationId_osmId: { organizationId: await currentOrganizationId(), osmId } }, select: { id: true, discardedAt: true } });
      if (existingLead && !existingLead.discardedAt) {
        const actor = createHumanCrmActor(user.id);
        const saveExistingAttempt = () => executeCrmCommand(prisma, actor, async (tx, actor) => {
          const current = await tx.lead.findUnique({ where: { id: existingLead.id } });
          if (!current || current.discardedAt) return null;
          if (effectKey) {
            const recorded = await tx.activity.findUnique({ where: { effectKey }, select: { leadId: true, actorId: true } });
            if (recorded?.actorId === actor.id && recorded.leadId === current.id) return current;
          }
          const saved = await tx.lead.update({
            where: { id: current.id, version: current.version },
            data: { lastMeaningfulInteractionAt: new Date(), postFollowUpAt: null, version: { increment: 1 } }
          });
          await tx.activity.create({
            data: withCrmActivityActor(actor, { leadId: current.id, type: 'CONTACT', channel, note, effectKey })
          });
          return saved;
        });
        let updatedLead;
        try {
          updatedLead = await saveExistingAttempt();
        } catch (retryError) {
          if (!(retryError instanceof Prisma.PrismaClientKnownRequestError) || retryError.code !== 'P2002' || !effectKey) throw retryError;
          const recorded = await prisma.activity.findUnique({ where: { effectKey }, select: { leadId: true, actorId: true } });
          updatedLead = recorded?.actorId === user.id && recorded.leadId === existingLead.id
            ? await prisma.lead.findUnique({ where: { id: recorded.leadId } })
            : null;
        }
        if (updatedLead) return Response.json({ lead: updatedLead, alreadyInCrm: true }, { status: 200 });
      }
      return Response.json({ error: 'Esta empresa já está no funil.', leadId: existingLead?.id, href: existingLead ? `/crm?lead=${existingLead.id}` : '/crm' }, { status: 409 });
    }
    throw error;
  }
}
