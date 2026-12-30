import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';

import { DashboardSharedSync } from '@/components/dashboard-shared-sync';
import { TodayQueue } from '@/components/today-queue';
import { getCurrentUser } from '@/lib/auth';
import { getCrmBoardVersion } from '@/lib/crm-board-version';
import { processCrmLifecycleForPageRequest } from '@/lib/crm-lifecycle-page-request';
import { getCurrentOrganization } from '@/lib/organizations';
import { queueFilterCookie } from '@/lib/today';
import { getTodayNextSteps, getTodayQueue } from '@/lib/today-queue';

/** "Hoje": where the system opens. The Painel lives at /painel. */
export default async function TodayPage({ searchParams }: { searchParams: Promise<{ period?: string }> }) {
  const user = await getCurrentUser();
  if (!user) redirect('/login');
  // Links saved while the Painel lived here.
  const { period } = await searchParams;
  if (period !== undefined) redirect(`/painel?period=${encodeURIComponent(period)}`);

  const now = new Date();
  await processCrmLifecycleForPageRequest(undefined, now);
  const [{ items, names }, boardVersion, organization, cookieStore] = await Promise.all([
    getTodayQueue(now), getCrmBoardVersion(), getCurrentOrganization().catch(() => null), cookies()
  ]);
  const date = new Intl.DateTimeFormat('pt-BR', { timeZone: 'America/Sao_Paulo', weekday: 'long', day: 'numeric', month: 'long' }).format(now);

  return <div className="mx-auto max-w-3xl space-y-section p-page pt-6 md:pt-10">
    <DashboardSharedSync version={boardVersion} />
    <TodayQueue
      items={items}
      names={names}
      memberId={user.id}
      initialFilter={cookieStore.get(queueFilterCookie)?.value === 'mine' ? 'mine' : 'team'}
      companyName={organization?.name ?? 'Arvello'}
      date={date.charAt(0).toUpperCase() + date.slice(1)}
      nextSteps={items.length ? null : await getTodayNextSteps()}
    />
  </div>;
}
