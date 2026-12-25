import { redirect } from 'next/navigation';

import { CompanyOnboarding } from '@/components/company-onboarding';
import { getCurrentUser } from '@/lib/auth';
import { getCurrentOrganization } from '@/lib/organizations';

export default async function OnboardingPage() {
  const user = await getCurrentUser();
  if (!user) redirect('/login');
  const organization = await getCurrentOrganization();
  if (organization?.onboardedAt) redirect('/');
  return <CompanyOnboarding firstName={(user.name || '').split(' ')[0]} />;
}
