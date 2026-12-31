import { getCurrentOrganization } from '@/lib/organizations';
import { redirect } from 'next/navigation';

import { SessionGuard } from '@/components/session-guard';
import { AppShell } from '@/components/app-shell';
import { NotificationSync } from '@/components/notification-sync';
import { vapidSettings } from '@/lib/push/config';
import { getCurrentUser, signOut } from '@/lib/auth';
import { pageAccount } from '@/lib/device-accounts';
import { forgetDevice } from '@/lib/push/devices';
import { getRequestBrand } from '@/lib/request-brand';
import { forgetAccounts } from '@/lib/saved-accounts';

async function logout() {
  'use server';
  // Signing out also takes the account off this device; the others stay.
  const account = await pageAccount();
  await forgetAccounts(account);
  await forgetDevice(account);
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

  const brand = await getRequestBrand();
  const logo = brand?.logo ? { url: brand.logo.url, tone: brand.logo.tone, companyName: brand.companyName } : null;

  const noticeKey = vapidSettings()?.publicKey;

  return <><SessionGuard />{noticeKey && <NotificationSync publicKey={noticeKey} />}<AppShell logo={logo} user={{ id: user.id, role: user.role, name: user.name || 'Membro', email: user.email || '', image: avatar, company: organization?.name }} onSignOut={logout}>{children}</AppShell></>;
}
