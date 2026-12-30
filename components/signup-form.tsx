import { redirect } from 'next/navigation';
import Link from 'next/link';
import { headers } from 'next/headers';

import { requestOrigin } from '@/lib/attempt-limit';
import { enterAccount, hasRoomFor } from '@/lib/sign-in';
import { registerMember, type SignupError } from '@/lib/signup';
import { RememberChoice } from './remember-choice';
import { Button, buttonClass, Field } from './ui';

const messages: Record<SignupError | 'full', string> = {
  full: 'Este aparelho já lembra 5 contas. Remova uma, ou desmarque “Lembrar esta conta”.',
  invalid: 'Preencha nome, e-mail válido e uma senha com pelo menos 8 caracteres.',
  email: 'Esse e-mail já tem uma conta. Entre com ele ou use outro.',
  invite: 'Este link de convite não vale mais. Peça um novo.',
  limit: 'Muitos cadastros em pouco tempo. Aguarde uma hora e tente de novo.'
};

export function SignupForm({ inviteToken, error, submitLabel, signedIn = false }: { inviteToken?: string; error?: string; submitLabel: string; signedIn?: boolean }) {
  async function register(formData: FormData) {
    'use server';
    const back = inviteToken ? `/convite/${encodeURIComponent(inviteToken)}` : '/cadastro';
    const keep = formData.has('remember');
    // Before creating anything: an account that could not be remembered would be a surprise.
    if (keep && !await hasRoomFor(String(formData.get('email') ?? ''))) redirect(`${back}?error=full`);
    const result = await registerMember(Object.fromEntries(formData), inviteToken, requestOrigin(await headers()));
    if (result.error) redirect(`${back}?error=${result.error}`);
    await enterAccount(result.email, result.password, keep);
    redirect('/');
  }

  const message = error && error in messages ? messages[error as SignupError | 'full'] : null;
  return <>
    {message && <p role="alert" className="mt-5 rounded-control bg-danger/10 px-4 py-3 text-body text-danger">{message}</p>}
    <form action={register} className="mt-6 space-y-4">
      <Field label="Seu nome" name="name" autoComplete="name" required minLength={2} maxLength={80} />
      <Field label="E-mail" name="email" type="email" autoComplete="email" placeholder="voce@empresa.com" required />
      <Field label="Senha" name="password" type="password" autoComplete="new-password" placeholder="Pelo menos 8 caracteres" required minLength={8} maxLength={128} />
      <RememberChoice />
      <Button type="submit" variant="primary" className="w-full">{submitLabel}</Button>
    </form>
    {signedIn ? <Link href="/" prefetch={false} className={buttonClass('quiet', 'mt-2 w-full')}>Cancelar e voltar</Link> : null}
    <p className="mt-5 flex flex-wrap items-center gap-x-1 border-t border-line pt-2 text-body text-ink-3">Já tem conta? <Link className="inline-flex min-h-tap items-center px-1 font-semibold text-brand-ink" href={signedIn ? '/login?adicionar=1' : '/login'}>Entrar</Link></p>
  </>;
}
