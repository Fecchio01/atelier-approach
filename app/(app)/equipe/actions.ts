'use server';

import { revalidatePath } from 'next/cache';
import { redirect } from 'next/navigation';

import { getCurrentUser } from '@/lib/auth';
import { roleLabels, type Role } from '@/lib/roles';
import { changeMemberRole, removeMember, renewInvite, restoreMember } from '@/lib/team';

async function run(work: (actor: { id: string; role?: string }) => Promise<void>) {
  const user = await getCurrentUser();
  if (!user) redirect('/login');
  let error = '';
  try {
    await work(user);
  } catch (failure) {
    error = failure instanceof Error ? failure.message : 'failed';
  }
  if (error) redirect(`/equipe?error=${encodeURIComponent(error)}`);
  revalidatePath('/equipe');
}

export async function changeRoleAction(formData: FormData) {
  const role = String(formData.get('role'));
  if (!(role in roleLabels)) return;
  await run((actor) => changeMemberRole(actor, String(formData.get('memberId')), role as Role));
}

export async function removeMemberAction(formData: FormData) {
  await run((actor) => removeMember(actor, String(formData.get('memberId'))));
}

export async function restoreMemberAction(formData: FormData) {
  await run((actor) => restoreMember(actor, String(formData.get('memberId'))));
}

export async function renewInviteAction() {
  await run((actor) => renewInvite(actor));
}
