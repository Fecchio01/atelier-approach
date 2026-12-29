export interface AssigneeLookup {
  memberProfile: {
    findUnique(args: { where: { id: string }; select: { removedAt: true } }): Promise<{ removedAt: Date | null } | null>;
    findFirst(args: { where: { role: 'OWNER'; removedAt: null }; orderBy: { createdAt: 'asc' }; select: { id: true } }): Promise<{ id: string } | null>;
  };
}

/** Work created automatically for someone who left goes to the company's owner. */
export async function activeAssigneeId(database: AssigneeLookup, memberId: string) {
  const member = await database.memberProfile.findUnique({ where: { id: memberId }, select: { removedAt: true } });
  if (!member?.removedAt) return memberId;
  const owner = await database.memberProfile.findFirst({ where: { role: 'OWNER', removedAt: null }, orderBy: { createdAt: 'asc' }, select: { id: true } });
  return owner?.id ?? memberId;
}
