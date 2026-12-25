'use client';

import { useState } from 'react';
import { CheckIcon, CopyIcon } from '@phosphor-icons/react';

export function InviteLink({ url }: { url: string }) {
  const [copied, setCopied] = useState(false);
  return <div className="mt-4 flex flex-col gap-2 sm:flex-row">
    <input readOnly value={url} aria-label="Link de convite" onFocus={(event) => event.currentTarget.select()} className="min-h-11 min-w-0 flex-1 rounded-xl border border-white/15 bg-[var(--atelier-surface-raised)] px-3 text-sm text-white/80" />
    <button type="button" onClick={() => void navigator.clipboard.writeText(url).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000); })} className="flex min-h-11 items-center justify-center gap-2 rounded-xl bg-[var(--atelier-green)] px-4 text-sm font-semibold text-[#101507]">
      {copied ? <><CheckIcon size={16} /> Copiado</> : <><CopyIcon size={16} /> Copiar link</>}
    </button>
  </div>;
}
