import { prisma } from '../db';

export const noticeKinds = ['followUp', 'morning', 'darwin'] as const;
export type NoticeKind = (typeof noticeKinds)[number];
export type NoticePreferences = Record<NoticeKind, boolean>;

export async function getPreferences(memberId: string): Promise<NoticePreferences> {
  const row = await prisma.notificationPreference.findFirst({ where: { memberId } });
  return { followUp: row?.followUp ?? false, morning: row?.morning ?? false, darwin: row?.darwin ?? false };
}

export async function setPreferences(memberId: string, changes: Partial<NoticePreferences>) {
  await prisma.notificationPreference.upsert({ where: { memberId }, create: { memberId, ...changes }, update: changes });
}
