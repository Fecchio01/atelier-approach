import { redirect } from 'next/navigation';
import Link from 'next/link';
import { headers } from 'next/headers';

import { requestOrigin } from '@/lib/attempt-limit';
import { signIn } from '@/lib/auth';
import { registerMember, type SignupError } from '@/lib/signup';

const messages: Record<SignupError, string> = {
  invalid: 'Preencha nome, e-mail válido e uma senha com pelo menos 8 caracteres.',
  email: 'Esse e-mail já tem uma conta. Entre com ele ou use outro.',
  invite: 'Este link de convite não vale mais. Peça um novo.',
  limit: 'Muitos cadastros em pouco tempo. Aguarde uma hora e tente de novo.'
};

const field = 'mt-2 block min-h-12 w-full rounded-xl border border-white/15 bg-[var(--atelier-surface-raised)] px-4 text-base text-white outline-none placeholder:text-white/25 focus:border-[var(--atelier-green)]';

export function SignupForm({ inviteToken, error, submitLabel }: { inviteToken?: string; error?: string; submitLabel: string }) {
  async function register(formData: FormData) {
    'use server';
    const result = await registerMember(Object.fromEntries(formData), inviteToken, requestOrigin(await headers()));
    if (result.error) redirect(`${inviteToken ? `/convite/${encodeURIComponent(inviteToken)}` : '/cadastro'}?error=${result.error}`);
    await signIn('credentials', { email: result.email, password: result.password, redirectTo: '/' });
  }

  const message = error && error in messages ? messages[error as SignupError] : null;
  return <>
    {message && <p role="alert" className="mt-5 rounded-xl border border-red-400/25 bg-red-400/10 px-4 py-3 text-sm text-red-100">{message}</p>}
    <form action={register} className="mt-6 space-y-4">
      <label className="block text-sm font-medium">Seu nome<input className={field} name="name" autoComplete="name" required minLength={2} maxLength={80} /></label>
      <label className="block text-sm font-medium">E-mail<input className={field} name="email" type="email" autoComplete="email" placeholder="voce@empresa.com" required /></label>
      <label className="block text-sm font-medium">Senha<input className={field} name="password" type="password" autoComplete="new-password" placeholder="Pelo menos 8 caracteres" required minLength={8} maxLength={128} /></label>
      <button type="submit" className="min-h-12 w-full rounded-xl bg-[var(--atelier-green)] font-semibold text-[#101507] hover:bg-[var(--atelier-green-hover)]">{submitLabel}</button>
    </form>
    <p className="mt-5 border-t border-white/10 pt-4 text-sm text-white/45">Já tem conta? <Link className="font-semibold text-[var(--atelier-green)]" href="/login">Entrar</Link></p>
  </>;
}
