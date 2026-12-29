import { getCurrentOrganization } from '@/lib/organizations';
import { redirect } from 'next/navigation';

import { SessionGuard } from '@/components/session-guard';
import { AppShell } from '@/components/app-shell';
import { getCurrentUser, signOut } from '@/lib/auth';

async function logout() {
  'use server';
  await signOut({ redirectTo: '/login' });
}

export default async function AppLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const user = await getCurrentUser();
  if (!user) redirect('/login');
  const organization = await getCurrentOrganization();
  if (organization && !organization.onboardedAt) redirect('/configurar-empresa');

  const avatar = user.image?.startsWith('data:image/')
    ? `/api/profile/avatar/${user.imageVersion}`
    : user.image;

  return <><SessionGuard /><AppShell user={{ id: user.id, role: user.role, name: user.name || 'Membro', email: user.email || '', image: avatar }} onSignOut={logout}>{children}</AppShell></>;
}
