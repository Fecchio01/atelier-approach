'use client';

import { ArrowRightIcon, CircleNotchIcon } from '@phosphor-icons/react';
import { useFormStatus } from 'react-dom';

import { Button } from './ui';

export function LoginSubmitButton() {
  const { pending } = useFormStatus();

  return <Button type="submit" variant="primary" className="w-full" aria-busy={pending} disabled={pending}>
    {pending
      ? <><CircleNotchIcon size={18} className="animate-spin motion-reduce:animate-none" aria-hidden="true" />Entrando...</>
      : <>Entrar <ArrowRightIcon size={18} aria-hidden="true" /></>}
  </Button>;
}
