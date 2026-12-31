import { readdirSync, readFileSync } from 'node:fs';
import { join } from 'node:path';
import { beforeEach, describe, expect, test, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ user: vi.fn() }));
vi.mock('../../lib/auth', () => ({ getCurrentUser: mocks.user }));

import { DELETE as deleteLead } from '../../app/api/leads/[id]/route';
import { DELETE as reopenDay } from '@/app/api/reports/route';
import { DELETE as emptyTrash } from '../../app/api/leads/trash/route';
import { POST as importResults } from '../../app/api/metric-imports/route';
import { DELETE as deleteImport } from '../../app/api/metric-imports/[batchId]/route';
import { GET as listTasks, POST as createTask } from '../../app/api/crm/tasks/route';
import { POST as bulkTasks } from '../../app/api/crm/tasks/bulk/route';
import { PATCH as updateTask } from '../../app/api/crm/tasks/[id]/route';
import { GET as session } from '../../app/api/session/route';
import { activeAssigneeId, type AssigneeLookup } from '../../lib/crm/active-assignee';
import { prisma } from '../../lib/db';
import { authenticateMember } from '../../lib/member-credentials';
import { registerMember } from '../../lib/signup';
import { getRemovedMembers, getTeamMembers, removeMember, restoreMember } from '../../lib/team';

const owner = { id: 'ta-owner', role: 'OWNER' };
const manager = { id: 'ta-manager', role: 'MANAGER' };
const seller = { id: 'ta-seller', role: 'SELLER' };
const inviteToken = 'ta-invite';
const currentToken = async () => (await prisma.organization.findUniqueOrThrow({ where: { id: 'arvello' } })).inviteToken;
const json = (body: unknown, method = 'POST') => new Request('http://localhost', { method, body: JSON.stringify(body) });

beforeEach(async () => {
  await prisma.lead.deleteMany();
  await prisma.memberProfile.deleteMany();
  await prisma.organization.upsert({ where: { id: 'arvello' }, create: { id: 'arvello', name: 'Arvello', inviteToken }, update: { inviteToken } });
  for (const member of [owner, manager, seller]) {
    await prisma.memberProfile.create({ data: { id: member.id, name: member.id, email: `${member.id}@atelier.test`, role: member.role as 'OWNER' } });
  }
  mocks.user.mockResolvedValue(seller);
});

describe('team membership', () => {
  test('removing someone replaces the invite link and restoring brings the same login back', async () => {
    const joined = await registerMember({ name: 'Pessoa Convidada', email: 'ta-guest@atelier.test', password: 'senha-de-teste' }, inviteToken);
    expect(joined.error).toBeUndefined();
    const guest = await prisma.memberProfile.findFirstOrThrow({ where: { email: 'ta-guest@atelier.test' } });

    await removeMember(manager, guest.id);

    expect(await currentToken()).not.toBe(inviteToken);
    await expect(registerMember({ name: 'Outro E-mail', email: 'ta-other@atelier.test', password: 'senha-de-teste' }, inviteToken)).resolves.toEqual({ error: 'invite' });
    await expect(authenticateMember('ta-guest@atelier.test', 'senha-de-teste')).resolves.toBeNull();
    expect((await getTeamMembers()).map(({ id }) => id)).not.toContain(guest.id);
    expect((await getRemovedMembers()).map(({ id }) => id)).toEqual([guest.id]);

    await expect(restoreMember(seller, guest.id)).rejects.toThrow('forbidden');
    await restoreMember(manager, guest.id);
    await expect(authenticateMember('ta-guest@atelier.test', 'senha-de-teste')).resolves.toMatchObject({ id: guest.id });
  });

  test('only an owner restores an owner, and a refused removal keeps the link', async () => {
    await expect(removeMember(seller, manager.id)).rejects.toThrow('forbidden');
    expect(await currentToken()).toBe(inviteToken);
    await prisma.memberProfile.create({ data: { id: 'ta-former', name: 'Ex-dono', email: 'ta-former@atelier.test', role: 'OWNER', removedAt: new Date() } });
    await expect(restoreMember(manager, 'ta-former')).rejects.toThrow('owner-only');
    await restoreMember(owner, 'ta-former');
    await expect(restoreMember(owner, 'ta-former')).rejects.toThrow('missing');
  });
});

describe('permanent deletion and imports', () => {
  const lead = () => prisma.lead.create({ data: { osmId: `ta/${Math.random()}`, name: 'Empresa', stage: 'DISCARDED', discardedAt: new Date() } });
  const params = (id: string) => ({ params: Promise.resolve({ id }) });

  test('refuses a seller on the server', async () => {
    const { id } = await lead();
    expect((await deleteLead(new Request('http://localhost'), params(id))).status).toBe(403);
    expect((await emptyTrash()).status).toBe(403);
    expect((await importResults(json({}))).status).toBe(403);
    expect((await deleteImport(new Request('http://localhost'), { params: Promise.resolve({ batchId: 'batch' }) })).status).toBe(403);
    expect((await reopenDay()).status).toBe(403);
    expect(await prisma.lead.count({ where: { id } })).toBe(1);
  });

  test('allows owners and managers', async () => {
    mocks.user.mockResolvedValue(manager);
    const { id } = await lead();
    expect((await deleteLead(new Request('http://localhost'), params(id))).status).toBe(200);
    await lead();
    mocks.user.mockResolvedValue(owner);
    expect(await (await emptyTrash()).json()).toEqual({ deletedCount: 1 });
    expect((await importResults(json({}))).status).toBe(400);
    expect((await deleteImport(new Request('http://localhost'), { params: Promise.resolve({ batchId: 'missing' }) })).status).toBe(404);
  });
});

test('a task never goes to someone who left', async () => {
  const lead = await prisma.lead.create({ data: { osmId: 'ta/task', name: 'Empresa' } });
  const task = await prisma.crmTask.create({ data: { leadId: lead.id, title: 'Ligar', type: 'PHONE', priority: 'NORMAL', dueDate: new Date(), assigneeId: manager.id, createdById: owner.id, updatedById: owner.id } });
  await removeMember(owner, manager.id);

  const create = await createTask(json({ leadId: lead.id, title: 'Nova', type: 'PHONE', priority: 'NORMAL', dueDate: new Date(Date.now() + 86_400_000).toISOString(), assigneeId: manager.id }));
  expect(create.status).toBe(404);
  const version = { id: task.id, updatedAt: task.updatedAt.toISOString() };
  expect((await bulkTasks(json({ action: 'REASSIGN', assigneeId: manager.id, items: [version] }))).status).toBe(404);
  const update = await updateTask(json({ action: 'UPDATE', assigneeId: manager.id, expectedUpdatedAt: version.updatedAt }, 'PATCH'), { params: Promise.resolve({ id: task.id }) });
  expect(update.status).toBe(404);

  const queue = await (await listTasks(new Request('http://localhost'))).json();
  expect(queue.members.map(({ id }: { id: string }) => id)).not.toContain(manager.id);
  expect(queue.items[0].assigneeName).toBe(manager.id);

  const lookup = prisma as unknown as AssigneeLookup;
  await expect(activeAssigneeId(lookup, manager.id)).resolves.toBe(owner.id);
  await expect(activeAssigneeId(lookup, seller.id)).resolves.toBe(seller.id);
});

describe('access check', () => {
  test('the session endpoint answers for open pages', async () => {
    expect((await session()).status).toBe(204);
    mocks.user.mockResolvedValue(null);
    expect((await session()).status).toBe(401);
  });

  test('every page and API route checks the person itself', () => {
    // Layouts do not run again when the person moves through the menu.
    const files = (dir: string, name: string) => readdirSync(dir, { recursive: true, encoding: 'utf8' }).filter((file) => file.endsWith(name)).map((file) => join(dir, file));
    const withoutPerson = /api\/(auth|cron|webhooks)\//;
    const unchecked = [...files('app/(app)', 'page.tsx'), ...files('app/api', 'route.ts')]
      .filter((file) => !withoutPerson.test(file))
      .filter((file) => {
        const source = readFileSync(file, 'utf8');
        return !source.startsWith("'use client'") && !source.includes('getCurrentUser()');
      });
    expect(unchecked).toEqual([]);
  });
});
