'use client';

import { useState } from 'react';
import { CheckIcon, CopyIcon } from '@phosphor-icons/react';

import { Button, Field } from './ui';

export function InviteLink({ url }: { url: string }) {
  const [copied, setCopied] = useState(false);
  return <div className="flex w-full flex-col gap-2 sm:flex-row sm:items-end">
    <Field label="Link de convite" hideLabel readOnly value={url} onFocus={(event) => event.currentTarget.select()} className="flex-1" />
    <Button variant="primary" onClick={() => void navigator.clipboard.writeText(url).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2000); })}>
      {copied ? <><CheckIcon size={16} /> Copiado</> : <><CopyIcon size={16} /> Copiar link</>}
    </Button>
  </div>;
}
