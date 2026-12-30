import Link from 'next/link';
import { CredentialsSignin } from 'next-auth';
import { redirect } from 'next/navigation';
import { ChartLineUpIcon, MagnifyingGlassIcon, SquaresFourIcon } from '@phosphor-icons/react/dist/ssr';

import { AccountForm, AccountRow } from '@/components/account-row';
import { AuthFrame } from '@/components/auth-frame';
import { BrandLogo } from '@/components/brand-logo';
import { LoginSubmitButton } from '@/components/login-submit-button';
import { RememberChoice } from '@/components/remember-choice';
import { buttonClass, Field } from '@/components/ui';
import { deviceAccounts, pageAccount } from '@/lib/device-accounts';
import { emailSettings } from '@/lib/email';
import { enterAccount, hasRoomFor } from '@/lib/sign-in';

const steps = [
  { icon: MagnifyingGlassIcon, title: 'Encontre', description: 'Pesquise empresas por região e nicho.' },
  { icon: SquaresFourIcon, title: 'Acompanhe', description: 'Organize cada conversa no funil.' },
  { icon: ChartLineUpIcon, title: 'Evolua', description: 'Veja metas e resultados em um só lugar.' }
];

const errors: Record<string, string> = {
  credentials: 'E-mail ou senha não conferem. Tente novamente.',
  blocked: 'Muitas tentativas de entrada. Aguarde 15 minutos e tente de novo.',
  expired: 'Essa conta precisa de uma nova entrada. Digite o e-mail e a senha dela.',
  full: 'Este aparelho já lembra 5 contas. Remova uma, ou desmarque “Lembrar esta conta”.'
};

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string; password?: string; adicionar?: string }> }) {
  const params = await searchParams;
  const [accounts, from] = await Promise.all([deviceAccounts(), pageAccount()]);
  const signedIn = accounts.some((account) => account.current && account.ok);
  const adding = signedIn && params.adicionar === '1';
  const again = adding ? '/login?adicionar=1&' : '/login?';

  async function authenticate(formData: FormData) {
    'use server';

    const email = String(formData.get('email') ?? '');
    const keep = formData.has('remember');
    if (keep && !await hasRoomFor(email)) redirect(`${again}error=full`);
    try {
      await enterAccount(email, String(formData.get('password') ?? ''), keep);
    } catch (error) {
      if (error instanceof CredentialsSignin) {
        redirect(`${again}error=${error.code === 'blocked' ? 'blocked' : 'credentials'}`);
      }
      throw error;
    }
    redirect('/');
  }

  const error = params.error ? errors[params.error] : null;
  const form = <>
    {error && <p role="alert" className="mt-5 rounded-control bg-danger/10 px-4 py-3 text-body text-danger">{error}</p>}
    {params.password === 'updated' && <p role="status" className="mt-5 rounded-control bg-brand-soft px-4 py-3 text-body text-brand-ink">Senha atualizada. Entre com a nova senha.</p>}

    <form action={authenticate} className="mt-6 space-y-4">
      <Field label="E-mail" name="email" type="email" autoComplete="email" placeholder="voce@empresa.com" required />
      <div className={emailSettings() ? '-mb-2' : undefined}>
        <Field label="Senha" name="password" type="password" autoComplete="current-password" placeholder="Sua senha" required />
        {emailSettings() && <Link className="inline-flex min-h-tap items-center text-body font-semibold text-brand-ink desk:min-h-9" href={adding ? '/esqueci-a-senha?adicionar=1' : '/esqueci-a-senha'}>Esqueci a senha</Link>}
      </div>
      <RememberChoice />
      <LoginSubmitButton />
    </form>
  </>;
  const signup = <p className="mt-3 flex flex-wrap items-center justify-center gap-x-1 text-body text-ink-3">Ainda não tem conta? <Link className="inline-flex min-h-tap items-center px-1 font-semibold text-brand-ink" href={adding ? '/cadastro?adicionar=1' : '/cadastro'}>Criar minha empresa</Link></p>;

  if (adding) return <AuthFrame eyebrow="Outra empresa neste aparelho" title="Adicionar conta" description="Entre com o e-mail e a senha da outra conta. Você alterna entre elas pelo menu.">
    {form}
    <Link href="/" prefetch={false} className={buttonClass('quiet', 'mt-2 w-full')}>Cancelar</Link>
    {signup}
  </AuthFrame>;

  return <main data-default-brand className="grid min-h-dvh bg-canvas text-ink lg:grid-cols-2">
    <section className="flex flex-col px-5 pt-6 sm:px-10 lg:bg-surface-1 lg:p-16">
      <div className="mx-auto w-full max-w-[26rem] lg:flex lg:flex-1 lg:flex-col">
        <BrandLogo className="w-[150px]" priority />
        <div className="mt-6 lg:my-auto lg:py-12">
          <p className="text-caption font-semibold text-brand-ink">Pesquisa · Funil · Resultados</p>
          <h1 className="mt-2 text-title font-bold lg:max-w-[12ch] lg:text-[3.25rem] lg:leading-[1.08] lg:tracking-[normal]">Seu próximo negócio começa aqui.</h1>
          <p className="mt-2 text-body text-ink-3 lg:mt-4 lg:text-headline lg:font-normal">Da primeira pesquisa ao fechamento, acompanhe cada oportunidade com clareza.</p>
        </div>
        <ul className="mt-4 grid grid-cols-3 gap-2 lg:mt-0 lg:grid-cols-1 lg:gap-4">
          {steps.map((step) => <li key={step.title} className="flex min-w-0 flex-col items-center gap-1 rounded-control bg-surface-1 px-1 py-2 text-center lg:flex-row lg:items-start lg:gap-3 lg:bg-transparent lg:p-0 lg:text-left">
            <step.icon size={20} weight="duotone" aria-hidden="true" className="shrink-0 text-brand-ink" />
            <div>
              <h2 className="text-caption font-semibold lg:text-body">{step.title}</h2>
              <p className="hidden text-body text-ink-3 lg:block">{step.description}</p>
            </div>
          </li>)}
        </ul>
      </div>
    </section>

    <section className="flex items-start justify-center px-5 py-6 sm:px-10 lg:items-center lg:py-16" aria-labelledby="login-title">
      <div className="w-full max-w-[26rem]">
        <div className="rounded-sheet bg-surface-1 p-5 shadow-raised sm:p-8 lg:bg-transparent lg:p-0 lg:shadow-none">
          <p className="text-caption font-semibold text-brand-ink">Bem-vindo de volta</p>
          <h2 id="login-title" className="mt-1 text-title font-bold lg:text-largetitle">Entrar na plataforma</h2>
          <p className="mt-2 text-body text-ink-3">Use seu e-mail e sua senha para continuar de onde parou.</p>

          {!signedIn && accounts.length > 0 && <section aria-labelledby="saved-title" className="mt-5">
            <h3 id="saved-title" className="text-caption font-semibold text-ink-3">Contas neste aparelho</h3>
            <ul className="mt-2 rounded-card bg-surface-2 p-1">
              {accounts.map((account) => <AccountRow key={account.id} account={{ ...account, current: false }} from={from} />)}
            </ul>
            {accounts.length > 1 && <AccountForm action="signout-all" from={from}>
              <button type="submit" className={buttonClass('quiet', '-ml-4 mt-1')}>Sair de todas</button>
            </AccountForm>}
          </section>}
          {form}
          {signup}
          <p className="mt-2 border-t border-line pt-4 text-caption text-ink-3">Seu perfil e a troca de senha ficam disponíveis dentro da plataforma.</p>
        </div>
      </div>
    </section>
  </main>;
}
