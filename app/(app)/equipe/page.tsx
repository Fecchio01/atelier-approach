import { headers } from 'next/headers';
import { redirect } from 'next/navigation';

import { MemberList, RemovedList, RenewInvite, type Person } from './team-list';
import { InviteLink } from '@/components/invite-link';
import { Group, PageHeading, Row } from '@/components/ui';
import { getCurrentUser } from '@/lib/auth';
import { getCurrentOrganization } from '@/lib/organizations';
import { canManage, roleDescriptions, roleLabels, type Role } from '@/lib/roles';
import { getRemovedMembers, getTeamMembers } from '@/lib/team';

const errors: Record<string, string> = {
  forbidden: 'Só o dono ou um gestor pode mudar a equipe.',
  'owner-only': 'Só um dono pode alterar outro dono.',
  'last-owner': 'A empresa precisa de pelo menos um dono.',
  self: 'Você não pode remover a própria conta.'
};

// Only what the screen shows crosses to the browser.
const person = ({ id, name, email, role, avatarUrl }: Person): Person => ({ id, name, email, role, avatarUrl });

export default async function TeamPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const user = await getCurrentUser();
  if (!user) redirect('/login');
  const [{ error }, members, organization, requestHeaders] = await Promise.all([searchParams, getTeamMembers(), getCurrentOrganization(), headers()]);
  const manages = canManage(user);
  const removedMembers = manages ? await getRemovedMembers() : [];
  const inviteUrl = `${requestHeaders.get('x-forwarded-proto') ?? 'https'}://${requestHeaders.get('host')}/convite/${organization?.inviteToken}`;

  return <div className="mx-auto max-w-2xl space-y-section p-page pt-6 md:pt-12">
    <PageHeading eyebrow={organization?.name ?? 'Empresa'} title="Equipe" description="Convide pessoas e escolha o que cada uma pode fazer." />
    {error && <p role="alert" className="rounded-card bg-danger/10 px-4 py-3 text-body text-danger">{errors[error] ?? 'Não consegui fazer essa alteração.'}</p>}

    <MemberList members={members.map(person)} currentUserId={user.id} manages={manages} />

    {manages && organization && <Group title="Convidar para a equipe" footer={`Quem abrir este link e se cadastrar entra na ${organization.name} como vendedor.`}>
      <Row><InviteLink url={inviteUrl} /></Row>
      <Row className="flex-wrap justify-between gap-y-0"><RenewInvite /><span className="text-caption text-ink-3">O link atual para de funcionar.</span></Row>
    </Group>}

    {removedMembers.length > 0 && <RemovedList members={removedMembers.map(person)} canRestoreOwners={user.role === 'OWNER'} />}

    <Group title="O que cada função pode fazer">
      {(Object.keys(roleLabels) as Role[]).map((role) => <Row key={role} className="flex-wrap items-baseline">
        <span className="w-20 shrink-0 text-body font-semibold text-ink">{roleLabels[role]}</span>
        <span className="min-w-0 flex-1 basis-40 text-body text-ink-3 [overflow-wrap:anywhere]">{roleDescriptions[role]}</span>
      </Row>)}
    </Group>
  </div>;
}
