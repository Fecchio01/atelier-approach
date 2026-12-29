import { Channel } from '@prisma/client';
import { z } from 'zod';

import { getCurrentUser } from '@/lib/auth';
import { createHumanCrmActor } from '@/lib/crm/actor';
import { executeCrmCommand } from '@/lib/crm/commands';
import { ContactError, registerContact } from '@/lib/crm/contact-registration';
import { prisma } from '@/lib/db';

const text = z.string().max(2000).nullish();
const schema = z.object({
  requestId: z.string().uuid(),
  channel: z.enum([Channel.WHATSAPP, Channel.PHONE]),
  outcome: z.enum(['REPLIED', 'NO_REPLY', 'CALL_LATER']),
  date: z.string().date().nullish(),
  time: z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/).nullish(),
  note: z.string().max(500).nullish(),
  target: z.union([
    z.object({ leadId: z.string().min(1).max(128) }).strict(),
    z.object({ candidateId: z.string().min(1).max(128) }).strict(),
    z.object({ business: z.object({
      osmId: z.string().min(1).max(256), name: z.string().min(1).max(512),
      phone: text, website: text, instagram: text, whatsapp: text, address: text, category: text,
      latitude: z.number().nullish(), longitude: z.number().nullish()
    }) }).strict()
  ])
});

export async function POST(request: Request) {
  const user = await getCurrentUser();
  if (!user) return Response.json({ error: 'Não autorizado.' }, { status: 401 });
  const input = schema.safeParse(await request.json().catch(() => null));
  if (!input.success) return Response.json({ error: 'Não foi possível entender o registro do contato.' }, { status: 400 });

  try {
    const result = await executeCrmCommand(prisma, createHumanCrmActor(user.id), (tx, actor) => registerContact(tx, actor, input.data));
    const { repeated, ...body } = result;
    return Response.json(body, { status: repeated ? 200 : 201 });
  } catch (error) {
    if (error instanceof ContactError) return Response.json({ error: error.message }, { status: error.status });
    throw error;
  }
}
