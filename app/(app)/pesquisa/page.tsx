import { redirect } from 'next/navigation';

import { ResearchScreen } from '@/components/research-screen';
import { getCurrentUser } from '@/lib/auth';
import { prisma } from '@/lib/db';
import { mapApiKey } from '@/lib/map-tiles';
import { loadSellerDescription } from '@/lib/research/buyer-profile';
import { suggestedNiches } from '@/lib/research/suggestions';

export default async function ResearchPage({ searchParams }: { searchParams: Promise<{ nicho?: string }> }) {
  const user = await getCurrentUser();
  if (!user) redirect('/login');
  const [{ nicho }, seller, settings] = await Promise.all([
    searchParams, loadSellerDescription(), prisma.agentAutomationSettings.findUnique({ where: { id: 'team' }, select: { prospectingNiches: true } })
  ]);
  return <ResearchScreen
    userId={user.id}
    suggestions={suggestedNiches(seller, settings?.prospectingNiches ?? [])}
    initialNiche={typeof nicho === 'string' ? nicho.slice(0, 80) : ''}
    mapKey={mapApiKey()}
  />;
}
