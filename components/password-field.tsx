'use client';

import { useId, useState, type ComponentProps } from 'react';
import { EyeIcon, EyeSlashIcon } from '@phosphor-icons/react';

import { fieldClass } from './ui';

/** A password being chosen, which the person may look at before saving. */
export function PasswordField({ label, hint, error, ...props }: Omit<ComponentProps<'input'>, 'type'> & { label: string; hint?: string; error?: string }) {
  const id = useId();
  const [shown, setShown] = useState(false);
  const note = error || hint;
  const Icon = shown ? EyeSlashIcon : EyeIcon;

  return <div className="grid min-w-0 gap-1.5">
    <label htmlFor={id} className="text-body font-medium text-ink">{label}</label>
    <div className="relative">
      <input id={id} type={shown ? 'text' : 'password'} autoCapitalize="none" autoCorrect="off" spellCheck={false}
        aria-invalid={error ? true : undefined} aria-describedby={note ? `${id}-note` : undefined} className={`${fieldClass} pr-12`} {...props} />
      <button type="button" aria-pressed={shown} aria-label="Mostrar senha" aria-controls={id} onClick={() => setShown((value) => !value)}
        className="absolute inset-y-0 right-0 flex w-11 items-center justify-center rounded-control text-ink-3 hover:text-ink">
        <Icon size={20} aria-hidden="true" />
      </button>
    </div>
    {note ? <p id={`${id}-note`} className={`text-caption ${error ? 'text-danger' : 'text-ink-3'}`}>{note}</p> : null}
  </div>;
}
