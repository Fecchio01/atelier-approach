import type { ReactNode } from 'react';
import { CheckIcon, XIcon } from '@phosphor-icons/react/dist/ssr';

import type { DeviceAccount } from '@/lib/device-accounts';

/** A form of this site that the browser posts itself, so the answer is a whole new page. */
export function AccountForm({ action, account, from, className, children }: { action: string; account?: string; from: string; className?: string; children: ReactNode }) {
  return <form method="post" action="/api/accounts" className={className}>
    <input type="hidden" name="action" value={action} />
    <input type="hidden" name="from" value={from} />
    {account ? <input type="hidden" name="account" value={account} /> : null}
    {children}
  </form>;
}

/** The company's logo, or its initial on its colour; the ring carries the colour in both cases. */
function Tile({ account }: { account: DeviceAccount }) {
  if (!account.ok) return <span aria-hidden="true" className="flex size-10 shrink-0 items-center justify-center rounded-control bg-surface-2 text-headline text-ink-4">?</span>;
  return <span aria-hidden="true" data-account-color={account.color} className="flex size-10 shrink-0 items-center justify-center overflow-hidden rounded-control text-headline font-semibold"
    style={{ boxShadow: `0 0 0 2px ${account.color}`, ...(account.logo ? {} : { background: account.color, color: account.onColor }) }}>
    {account.logo
      // eslint-disable-next-line @next/next/no-img-element -- the image itself, already in the list
      ? <img src={account.logo.url} alt="" data-logo-tone={account.logo.tone} className="company-logo size-full object-contain" />
      : account.company.trim()[0]?.toLocaleUpperCase('pt-BR')}
  </span>;
}

function Names({ account }: { account: DeviceAccount }) {
  return <span className="min-w-0 flex-1 text-left [overflow-wrap:anywhere]">
    <span className="block text-body font-semibold text-ink">{account.ok ? account.company : account.email}</span>
    <span className={`block text-caption ${account.ok ? 'text-ink-3' : 'text-warning'}`}>{account.ok ? account.name : 'Entre de novo'}</span>
  </span>;
}

const row = 'flex min-h-16 w-full items-center gap-3 rounded-control px-3 py-2';

/** One account of the device: the current one is marked, the others open with one touch. */
export function AccountRow({ account, from, onSignIn }: { account: DeviceAccount; from: string; onSignIn?: string }) {
  if (account.current) return <li aria-current="true" className={row}>
    <Tile account={account} />
    <Names account={account} />
    <CheckIcon size={20} weight="bold" role="img" aria-label="Conta em uso" className="shrink-0 text-brand-ink" />
  </li>;

  const name = account.ok ? `${account.company}, ${account.name}` : account.email;
  return <li className="flex items-center gap-1">
    {account.ok ? <AccountForm action="switch" account={account.id} from={from} className="min-w-0 flex-1">
      <button type="submit" aria-label={`Trocar para ${name}`} className={`${row} hover:bg-surface-3`}>
        <Tile account={account} />
        <Names account={account} />
      </button>
    </AccountForm> : onSignIn ? <a href={onSignIn} className={`${row} min-w-0 flex-1 hover:bg-surface-3`}>
      <Tile account={account} />
      <Names account={account} />
    </a> : <span className={`${row} min-w-0 flex-1`}>
      <Tile account={account} />
      <Names account={account} />
    </span>}
    <AccountForm action="remove" account={account.id} from={from} className="shrink-0">
      <button type="submit" aria-label={`Remover ${name} deste aparelho`} className="flex size-tap items-center justify-center rounded-full text-ink-3 hover:bg-surface-3 hover:text-ink">
        <XIcon size={18} aria-hidden="true" />
      </button>
    </AccountForm>
  </li>;
}
