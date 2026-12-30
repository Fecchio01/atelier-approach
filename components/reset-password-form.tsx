'use client';

import Link from 'next/link';
import { useActionState, useEffect, useState } from 'react';

import { LoginSubmitButton } from './login-submit-button';
import { PasswordField } from './password-field';
import { buttonClass, Spinner } from './ui';

type State = 'invalid' | 'password' | null;

/** The code comes after `#`, which the browser keeps to itself, so only the page can read it. */
export function ResetPasswordForm({ check, save }: {
  check: (code: string) => Promise<boolean>;
  save: (state: State, formData: FormData) => Promise<State>;
}) {
  const [link, setLink] = useState<{ code: string; alive: boolean } | null>(null);
  const [result, action] = useActionState<State, FormData>(save, null);

  useEffect(() => {
    let current = '';
    async function read() {
      const code = current = window.location.hash.slice(1);
      setLink(null);
      // Unreachable server: let the person try, saving checks again.
      const alive = code ? await check(code).catch(() => true) : false;
      if (code === current) setLink({ code, alive });
    }
    void read();
    window.addEventListener('hashchange', read);
    return () => window.removeEventListener('hashchange', read);
  }, [check]);

  if (!link) return <div className="mt-6 flex min-h-24 items-center justify-center"><Spinner label="Conferindo o link…" /></div>;

  if (!link.alive || result === 'invalid') return <>
    <p role="alert" className="mt-5 rounded-control bg-danger/10 px-4 py-3 text-body text-danger">Este link não vale mais. Ele funciona uma vez só, por 30 minutos, e um pedido novo cancela o anterior.</p>
    <Link href="/esqueci-a-senha" prefetch={false} className={buttonClass('primary', 'mt-6 w-full')}>Pedir outro link</Link>
    <Link href="/login" prefetch={false} className={buttonClass('quiet', 'mt-2 w-full')}>Voltar para a entrada</Link>
  </>;

  return <form action={action} className="mt-6 space-y-4">
    <input type="hidden" name="code" value={link.code} />
    <PasswordField label="Senha nova" name="password" autoComplete="new-password" required minLength={8} maxLength={128} hint="Pelo menos 8 caracteres."
      error={result === 'password' ? 'A senha precisa ter de 8 a 128 caracteres.' : undefined} />
    <LoginSubmitButton label="Salvar senha" pendingLabel="Salvando..." />
    <p className="text-caption text-ink-3">Ao salvar, todos os aparelhos saem da conta e você entra com a senha nova.</p>
  </form>;
}
