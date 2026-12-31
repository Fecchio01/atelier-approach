'use client';

import { useState, useTransition } from 'react';

import { ProfileAvatar } from '@/components/profile-avatar';
import { Button, Group, Row, Spinner } from '@/components/ui';
import { Menu } from '@/components/ui/menu';
import { Sheet } from '@/components/ui/sheet';
import { useToast } from '@/components/ui/toast';
import { roleLabels, type Role } from '@/lib/roles';
import { changeRoleAction, removeMemberAction, renewInviteAction, restoreMemberAction } from './actions';

export type Person = { id: string; name: string; email: string; role: Role; avatarUrl?: string | null };

// A refused change redirects to /equipe?error=…, so what follows the await only runs on success.
function form(fields: Record<string, string>) {
  const data = new FormData();
  for (const [key, value] of Object.entries(fields)) data.set(key, value);
  return data;
}

function Identity({ person, you = false }: { person: Person; you?: boolean }) {
  return <div className="flex min-w-0 flex-1 basis-28 items-center gap-3">
    <ProfileAvatar name={person.name} src={person.avatarUrl?.startsWith('data:') ? null : person.avatarUrl} />
    <div className="min-w-0">
      <p className="text-body font-semibold text-ink [overflow-wrap:anywhere]">{person.name}{you ? <span className="ml-1.5 font-normal text-ink-4">você</span> : null}</p>
      <p className="text-caption text-ink-3 [overflow-wrap:anywhere]">{person.email}</p>
    </div>
  </div>;
}

export function MemberList({ members, currentUserId, manages }: { members: Person[]; currentUserId: string; manages: boolean }) {
  const [pending, startTransition] = useTransition();
  const [busyId, setBusyId] = useState('');
  const [leaving, setLeaving] = useState<Person | null>(null);
  const notify = useToast();

  function run(person: Person, work: () => Promise<void>, message: string, onUndo?: () => void) {
    setBusyId(person.id);
    startTransition(async () => {
      await work();
      notify({ message, onUndo });
    });
  }

  function changeRole(person: Person, role: Role) {
    if (role === person.role) return;
    const set = (next: Role) => () => changeRoleAction(form({ memberId: person.id, role: next }));
    run(person, set(role), `${person.name} agora é ${roleLabels[role]}.`,
      () => run(person, set(person.role), `${person.name} voltou a ser ${roleLabels[person.role]}.`));
  }

  function remove(person: Person) {
    setLeaving(null);
    const data = () => form({ memberId: person.id });
    run(person, () => removeMemberAction(data()), `${person.name} foi removido da equipe.`,
      () => run(person, () => restoreMemberAction(data()), `${person.name} voltou para a equipe.`));
  }

  return <>
    <Group title={`Pessoas (${members.length})`}>
      {members.map((person) => <Row key={person.id} className="min-h-16 flex-wrap justify-end">
        <Identity person={person} you={person.id === currentUserId} />
        {/* Role and menu drop together to a second line when the name needs the width. */}
        <div className="flex shrink-0 items-center gap-3">
        {pending && busyId === person.id
          ? <Spinner label="Salvando…" />
          : <span className="text-body text-ink-3">{roleLabels[person.role]}</span>}
        {manages ? <Menu label={`Opções de ${person.name}`} items={[
          ...(Object.keys(roleLabels) as Role[]).map((role) => ({ label: roleLabels[role], checked: role === person.role, onSelect: () => changeRole(person, role) })),
          ...(person.id === currentUserId ? [] : [{ label: 'Remover da equipe', danger: true, onSelect: () => setLeaving(person) }])
        ]} /> : null}
        </div>
      </Row>)}
    </Group>

    <Sheet
      open={leaving !== null}
      onClose={() => setLeaving(null)}
      title={`Remover ${leaving?.name ?? ''}?`}
      description={`${leaving?.name ?? ''} perde o acesso agora e o link de convite muda.`}
    >
      <div className="mt-5 grid gap-2">
        <Button variant="danger" onClick={() => leaving && remove(leaving)}>Confirmar remoção</Button>
        <Button onClick={() => setLeaving(null)}>Cancelar</Button>
      </div>
    </Sheet>
  </>;
}

export function RemovedList({ members, canRestoreOwners }: { members: Person[]; canRestoreOwners: boolean }) {
  const [pending, startTransition] = useTransition();
  const notify = useToast();

  return <Group title="Pessoas removidas" footer="Quem for reativado volta a entrar com o mesmo e-mail e a mesma senha.">
    {members.map((person) => <Row key={person.id} className="min-h-16 flex-wrap justify-end">
      <Identity person={person} />
      <span className="shrink-0 text-caption text-ink-4">{roleLabels[person.role]}</span>
      {person.role !== 'OWNER' || canRestoreOwners ? <Button variant="quiet" disabled={pending} aria-label={`Reativar ${person.name}`} onClick={() => startTransition(async () => {
        await restoreMemberAction(form({ memberId: person.id }));
        notify({ message: `${person.name} voltou para a equipe.` });
      })}>Reativar</Button> : null}
    </Row>)}
  </Group>;
}

export function RenewInvite() {
  const [pending, startTransition] = useTransition();
  const notify = useToast();

  return <Button variant="quiet" className="-ml-4" disabled={pending} onClick={() => startTransition(async () => {
    await renewInviteAction();
    notify({ message: 'Link novo criado. O anterior parou de funcionar.' });
  })}>Gerar um link novo</Button>;
}
