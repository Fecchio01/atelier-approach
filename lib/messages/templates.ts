import { prisma } from '@/lib/db';

import type { MessageTemplateView, TemplateInput } from './input';
import { starterTemplates } from './starters';

const STARTER = 'starter:';
const view = (row: { id: string; starterKey: string | null; title: string; niche: string; body: string; archivedAt: Date | null }): MessageTemplateView => ({
  id: row.starterKey ? `${STARTER}${row.starterKey}` : row.id, title: row.title, niche: row.niche, body: row.body, archived: row.archivedAt !== null
});

/** The current company's messages: the starting ones (changed or not), then the ones it wrote. */
export async function listMessageTemplates(): Promise<MessageTemplateView[]> {
  const rows = await prisma.messageTemplate.findMany({ orderBy: [{ createdAt: 'asc' }, { id: 'asc' }] });
  const starters = starterTemplates.map(({ key, title, niche, body }) => {
    const row = rows.find((candidate) => candidate.starterKey === key);
    return row ? view(row) : { id: `${STARTER}${key}`, title, niche, body, archived: false };
  });
  return [...starters, ...rows.filter((row) => !row.starterKey).map(view)];
}

// Far above what a team keeps by hand; only stops a runaway client.
const MOST_TEMPLATES = 200;

export async function createMessageTemplate(input: TemplateInput, userId: string) {
  if (await prisma.messageTemplate.count() >= MOST_TEMPLATES) return null;
  return view(await prisma.messageTemplate.create({ data: { ...input, createdById: userId } }));
}

/** Changes or archives one message of the current company. Null when it has no such message. */
export async function changeMessageTemplate(id: string, change: TemplateInput | { archived: boolean }, userId: string) {
  const data = 'archived' in change ? { archivedAt: change.archived ? new Date() : null } : change;
  if (id.startsWith(STARTER)) {
    const starter = starterTemplates.find(({ key }) => `${STARTER}${key}` === id);
    if (!starter) return null;
    const { key, title, niche, body } = starter;
    // The first change writes the company's own copy.
    await prisma.messageTemplate.createMany({ data: [{ starterKey: key, title, niche, body, createdById: userId }], skipDuplicates: true });
    await prisma.messageTemplate.updateMany({ where: { starterKey: key }, data });
    return view(await prisma.messageTemplate.findFirstOrThrow({ where: { starterKey: key } }));
  }
  const changed = await prisma.messageTemplate.updateMany({ where: { id, starterKey: null }, data });
  return changed.count ? view(await prisma.messageTemplate.findFirstOrThrow({ where: { id } })) : null;
}
