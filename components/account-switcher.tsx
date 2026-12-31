'use client';

import { useEffect, useState } from 'react';
import { GearSixIcon, PlusIcon, SignOutIcon } from '@phosphor-icons/react';

import { accountNoteKey, openAccountsEvent } from '@/lib/account-page';
import type { DeviceAccount } from '@/lib/device-accounts';
import { AccountForm, AccountRow } from './account-row';
import { AppNavigationLink } from './app-navigation-link';
import { buttonClass, Skeleton, Spinner } from './ui';
import { Sheet } from './ui/sheet';
import { useToast } from './ui/toast';

export type DeviceAccounts = { accounts: DeviceAccount[]; remembered: boolean; max: number };

/** Asked each time: names, colours and which accounts still open are the server's to say. */
export async function loadDeviceAccounts() {
  const response = await fetch('/api/accounts', { cache: 'no-store' });
  if (!response.ok) throw new Error(String(response.status));
  return await response.json() as DeviceAccounts;
}

const action = buttonClass('quiet', 'w-full !justify-start');

/** The accounts of this device: who is in use, the others one touch away. */
export function AccountSwitcher({ from, onNavigationStart }: {
  from: string;
  onNavigationStart: React.ComponentProps<typeof AppNavigationLink>['onNavigationStart'];
}) {
  const [open, setOpen] = useState(false);
  const [data, setData] = useState<DeviceAccounts | null>(null);
  const [failed, setFailed] = useState(false);
  const [leaving, setLeaving] = useState(false);
  const notify = useToast();

  useEffect(() => {
    const show = () => {
      setData(null);
      setFailed(false);
      setOpen(true);
      loadDeviceAccounts().then(setData, () => setFailed(true));
    };
    window.addEventListener(openAccountsEvent, show);
    return () => window.removeEventListener(openAccountsEvent, show);
  }, []);

  useEffect(() => {
    try {
      if (!window.sessionStorage.getItem(accountNoteKey)) return;
      window.sessionStorage.removeItem(accountNoteKey);
    } catch { return; }
    notify({ message: 'A conta mudou em outra aba. Esta foi atualizada, e nada dela foi salvo na conta nova.' });
  }, []);

  const several = (data?.accounts.length ?? 0) > 1;
  const full = data ? data.accounts.length >= data.max : false;

  return <Sheet open={open} onClose={() => setOpen(false)} title={several ? 'Contas' : 'Sua conta'}>
    <div className="mt-3" onSubmit={() => setLeaving(true)} aria-busy={leaving || undefined}>
      {failed ? <p role="alert" className="text-body text-danger">Não consegui carregar as contas. Feche e tente de novo.</p> : null}
      {!data && !failed ? <div role="status" aria-label="Carregando contas"><Skeleton className="h-16 w-full" /></div> : null}
      {several ? <ul aria-label="Contas neste aparelho" className="rounded-card bg-surface-2 p-1">
        {data!.accounts.map((account) => <AccountRow key={account.id} account={account} from={from} onSignIn="/login?adicionar=1" />)}
      </ul> : null}
      {data && !data.remembered ? <p className="mt-3 text-caption text-ink-3">Esta conta não está lembrada neste aparelho: ao trocar, será preciso entrar de novo.</p> : null}
      <div className="mt-3 grid gap-0.5">
        {data ? <AccountForm action="add" from={from}>
          <button type="submit" disabled={full} className={action}><PlusIcon size={18} aria-hidden="true" /> Adicionar conta</button>
        </AccountForm> : null}
        {full ? <p className="px-4 pb-1 text-caption text-ink-3">Este aparelho já lembra {data!.max} contas. Remova uma para adicionar outra.</p> : null}
        <AppNavigationLink href="/configuracoes" label="Configurações" onNavigationStart={onNavigationStart} onClick={() => setOpen(false)} className={action}>
          <GearSixIcon size={18} aria-hidden="true" /> Configurações
        </AppNavigationLink>
        <AccountForm action="signout" from={from}>
          <button type="submit" className={action}><SignOutIcon size={18} aria-hidden="true" /> Sair desta conta</button>
        </AccountForm>
        {several ? <AccountForm action="signout-all" from={from}>
          <button type="submit" className={`${action} !text-danger`}>Sair de todas</button>
        </AccountForm> : null}
      </div>
      {leaving ? <p className="mt-2 flex justify-center"><Spinner label="Abrindo…" /></p> : null}
    </div>
  </Sheet>;
}
