import { headers } from 'next/headers';
import { redirect } from 'next/navigation';

import { changeRoleAction, removeMemberAction, renewInviteAction, restoreMemberAction } from './actions';
import { InviteLink } from '@/components/invite-link';
import { ProfileAvatar } from '@/components/profile-avatar';
import { PageHeading, Surface } from '@/components/ui';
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

export default async function TeamPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const user = await getCurrentUser();
  if (!user) redirect('/login');
  const [{ error }, members, organization, requestHeaders] = await Promise.all([searchParams, getTeamMembers(), getCurrentOrganization(), headers()]);
  const manages = canManage(user);
  const removedMembers = manages ? await getRemovedMembers() : [];
  const inviteUrl = `${requestHeaders.get('x-forwarded-proto') ?? 'https'}://${requestHeaders.get('host')}/convite/${organization?.inviteToken}`;

  return <div className="mx-auto max-w-[980px] space-y-6 p-4 md:p-8">
    <PageHeading eyebrow={organization?.name ?? 'Empresa'} title="Equipe" description="Convide pessoas e escolha o que cada uma pode fazer." />
    {error && <p role="alert" className="rounded-xl border border-red-400/25 bg-red-400/10 px-4 py-3 text-sm text-red-100">{errors[error] ?? 'Não consegui fazer essa alteração.'}</p>}

    {manages && organization && <Surface className="p-5">
      <h2 className="text-base font-semibold">Convidar para a equipe</h2>
      <p className="mt-1 text-sm text-white/50">Quem abrir este link e se cadastrar entra na {organization.name} como vendedor.</p>
      <InviteLink url={inviteUrl} />
      <form action={renewInviteAction}><button className="mt-3 text-xs text-white/45 underline hover:text-white">Gerar um link novo (o atual para de funcionar)</button></form>
    </Surface>}

    <Surface className="p-2 sm:p-4">
      <ul className="divide-y divide-white/[0.07]">
        {members.map((member) => <li key={member.id} className="flex flex-col gap-3 p-3 sm:flex-row sm:items-center">
          <div className="flex min-w-0 flex-1 items-center gap-3">
            <ProfileAvatar name={member.name} src={member.avatarUrl?.startsWith('data:') ? null : member.avatarUrl} />
            <div className="min-w-0">
              <p className="truncate text-sm font-semibold">{member.name}{member.id === user.id && <span className="ml-2 text-xs font-normal text-white/40">você</span>}</p>
              <p className="truncate text-xs text-white/45">{member.email}</p>
            </div>
          </div>
          {manages ? <div className="flex flex-wrap items-center gap-2">
            <form action={changeRoleAction} className="flex items-center gap-2">
              <input type="hidden" name="memberId" value={member.id} />
              <select name="role" defaultValue={member.role} key={member.role} aria-label={`Função de ${member.name}`} className="min-h-10 rounded-lg border border-white/15 bg-[var(--atelier-surface-raised)] px-2 text-sm">
                {(Object.keys(roleLabels) as Role[]).map((role) => <option key={role} value={role}>{roleLabels[role]}</option>)}
              </select>
              <button className="min-h-10 rounded-lg border border-white/15 px-3 text-sm hover:border-[var(--atelier-green)]">Salvar</button>
            </form>
            {member.id !== user.id && <details className="relative">
              <summary className="cursor-pointer list-none px-2 py-2 text-sm text-white/45 hover:text-red-300">Remover</summary>
              <form action={removeMemberAction} className="absolute right-0 z-10 mt-1 w-56 rounded-xl border border-white/15 bg-[var(--atelier-surface-raised)] p-3 text-xs">
                <input type="hidden" name="memberId" value={member.id} />
                <p className="text-white/70">{member.name} perde o acesso agora e o link de convite muda.</p>
                <button className="mt-2 min-h-9 w-full rounded-lg bg-red-500/80 font-semibold text-white">Confirmar remoção</button>
              </form>
            </details>}
          </div> : <span className="rounded-full border border-white/15 px-3 py-1 text-xs text-white/70">{roleLabels[member.role]}</span>}
        </li>)}
      </ul>
    </Surface>

    {removedMembers.length > 0 && <Surface className="p-5">
      <h2 className="text-base font-semibold">Pessoas removidas</h2>
      <p className="mt-1 text-sm text-white/50">Quem for reativado volta a entrar com o mesmo e-mail e a mesma senha.</p>
      <ul className="mt-3 divide-y divide-white/[0.07]">
        {removedMembers.map((member) => <li key={member.id} className="flex flex-wrap items-center gap-3 py-3">
          <div className="min-w-0 flex-1">
            <p className="truncate text-sm font-semibold">{member.name} <span className="ml-1 text-xs font-normal text-white/40">{roleLabels[member.role]}</span></p>
            <p className="truncate text-xs text-white/45">{member.email}</p>
          </div>
          {(member.role !== 'OWNER' || user.role === 'OWNER') && <form action={restoreMemberAction}>
            <input type="hidden" name="memberId" value={member.id} />
            <button aria-label={`Reativar ${member.name}`} className="min-h-10 rounded-lg border border-white/15 px-3 text-sm hover:border-[var(--atelier-green)]">Reativar</button>
          </form>}
        </li>)}
      </ul>
    </Surface>}

    <dl className="grid gap-3 sm:grid-cols-3">
      {(Object.keys(roleLabels) as Role[]).map((role) => <div key={role} className="rounded-xl border border-white/10 p-4"><dt className="text-sm font-semibold text-[var(--atelier-green)]">{roleLabels[role]}</dt><dd className="mt-1 text-xs leading-5 text-white/50">{roleDescriptions[role]}</dd></div>)}
    </dl>
  </div>;
}
