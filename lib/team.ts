import { prisma } from './db';
import { canManage, type Role } from './roles';
import { newInviteToken } from './signup';
import { currentOrganizationId } from './tenant';

type Actor = { id: string; role?: string | null };

export function getTeamMembers() {
  return prisma.memberProfile.findMany({
    where: { removedAt: null },
    select: { id: true, name: true, email: true, avatarUrl: true, role: true },
    orderBy: [{ role: 'asc' }, { name: 'asc' }]
  });
}

export function getRemovedMembers() {
  return prisma.memberProfile.findMany({
    where: { removedAt: { not: null } },
    select: { id: true, name: true, email: true, role: true },
    orderBy: { name: 'asc' }
  });
}

async function assertCanEdit(actor: Actor, memberId: string, nextRole: Role | null) {
  if (!canManage(actor)) throw new Error('forbidden');
  const member = await prisma.memberProfile.findUnique({ where: { id: memberId }, select: { role: true, removedAt: true } });
  if (!member || member.removedAt) throw new Error('missing');
  // Only an owner creates or changes owners, and the company never stays without one.
  if ((member.role === 'OWNER' || nextRole === 'OWNER') && actor.role !== 'OWNER') throw new Error('owner-only');
  if (member.role === 'OWNER' && nextRole !== 'OWNER' && await prisma.memberProfile.count({ where: { role: 'OWNER', removedAt: null } }) <= 1) throw new Error('last-owner');
}

export async function changeMemberRole(actor: Actor, memberId: string, role: Role) {
  await assertCanEdit(actor, memberId, role);
  await prisma.memberProfile.update({ where: { id: memberId }, data: { role } });
}

export async function removeMember(actor: Actor, memberId: string) {
  if (actor.id === memberId) throw new Error('self');
  await assertCanEdit(actor, memberId, null);
  const organizationId = await currentOrganizationId();
  // Whoever leaves may have kept the invite link, so it changes together.
  await prisma.$transaction([
    prisma.memberProfile.update({ where: { id: memberId }, data: { removedAt: new Date() } }),
    prisma.pushSubscription.deleteMany({ where: { memberId } }),
    prisma.organization.update({ where: { id: organizationId }, data: { inviteToken: newInviteToken() } })
  ]);
}

/** Brings the person back with the same e-mail, password and role. */
export async function restoreMember(actor: Actor, memberId: string) {
  if (!canManage(actor)) throw new Error('forbidden');
  const member = await prisma.memberProfile.findUnique({ where: { id: memberId }, select: { role: true, removedAt: true } });
  if (!member?.removedAt) throw new Error('missing');
  if (member.role === 'OWNER' && actor.role !== 'OWNER') throw new Error('owner-only');
  await prisma.memberProfile.update({ where: { id: memberId }, data: { removedAt: null } });
}

export async function renewInvite(actor: Actor) {
  if (!canManage(actor)) throw new Error('forbidden');
  await prisma.organization.update({ where: { id: await currentOrganizationId() }, data: { inviteToken: newInviteToken() } });
}
