import Link from 'next/link';
import { headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { after } from 'next/server';

import { AuthFrame } from '@/components/auth-frame';
import { LoginSubmitButton } from '@/components/login-submit-button';
import { buttonClass, Field } from '@/components/ui';
import { emailSettings } from '@/lib/email';
import { allowResetRequest, sendResetLink } from '@/lib/password-reset';

export default async function ForgotPasswordPage({ searchParams }: { searchParams: Promise<{ adicionar?: string; enviado?: string }> }) {
  if (!emailSettings()) redirect('/login');
  const { adicionar, enviado } = await searchParams;
  const adding = adicionar === '1';
  const entry = adding ? '/login?adicionar=1' : '/login';
  const here = adding ? '/esqueci-a-senha?adicionar=1' : '/esqueci-a-senha';

  async function ask(formData: FormData) {
    'use server';

    if (!emailSettings()) redirect('/login');
    const email = String(formData.get('email') ?? '').trim().toLowerCase().slice(0, 160);
    // Nothing here depends on the account: whatever does runs after the answer has gone.
    if (email && await allowResetRequest(email, await headers())) after(() => sendResetLink(email));
    redirect(`${here}${adding ? '&' : '?'}enviado=1`);
  }

  if (enviado === '1') return <AuthFrame eyebrow="Recuperar acesso" title="Confira seu e-mail" description="Se houver uma conta com esse e-mail, enviamos um link para criar uma senha nova. Ele vale por 30 minutos.">
    <p className="mt-3 text-body text-ink-3">Não chegou? Olhe a caixa de spam ou espere alguns minutos antes de pedir outro.</p>
    <Link href={entry} prefetch={false} className={buttonClass('primary', 'mt-6 w-full')}>Voltar para a entrada</Link>
    <Link href={here} prefetch={false} className={buttonClass('quiet', 'mt-2 w-full')}>Pedir de novo</Link>
  </AuthFrame>;

  return <AuthFrame eyebrow="Recuperar acesso" title="Esqueci a senha" description="Diga o e-mail da sua conta. Enviamos um link para você criar outra senha.">
    <form action={ask} className="mt-6 space-y-4">
      <Field label="E-mail" name="email" type="email" autoComplete="email" placeholder="voce@empresa.com" required maxLength={160} />
      <LoginSubmitButton label="Enviar link" pendingLabel="Enviando..." />
    </form>
    <Link href={entry} prefetch={false} className={buttonClass('quiet', 'mt-2 w-full')}>Voltar para a entrada</Link>
  </AuthFrame>;
}
