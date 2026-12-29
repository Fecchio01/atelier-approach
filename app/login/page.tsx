import Link from 'next/link';
import { CredentialsSignin } from 'next-auth';
import { redirect } from 'next/navigation';
import { ChartLineUpIcon, MagnifyingGlassIcon, SquaresFourIcon } from '@phosphor-icons/react/dist/ssr';

import { signIn } from '@/lib/auth';
import { BrandLogo } from '@/components/brand-logo';
import { LoginSubmitButton } from '@/components/login-submit-button';
import { Field } from '@/components/ui';

const steps = [
  { icon: MagnifyingGlassIcon, title: 'Encontre', description: 'Pesquise empresas por região e nicho.' },
  { icon: SquaresFourIcon, title: 'Acompanhe', description: 'Organize cada conversa no funil.' },
  { icon: ChartLineUpIcon, title: 'Evolua', description: 'Veja metas e resultados em um só lugar.' }
];

export default async function LoginPage({ searchParams }: { searchParams: Promise<{ error?: string; password?: string }> }) {
  const params = await searchParams;

  async function authenticate(formData: FormData) {
    'use server';

    formData.set('redirectTo', '/');
    try {
      await signIn('credentials', formData);
    } catch (error) {
      if (error instanceof CredentialsSignin) {
        redirect(`/login?error=${error.code === 'blocked' ? 'blocked' : 'credentials'}`);
      }
      throw error;
    }
  }

  const error = params.error === 'credentials' ? 'E-mail ou senha não conferem. Tente novamente.'
    : params.error === 'blocked' ? 'Muitas tentativas de entrada. Aguarde 15 minutos e tente de novo.'
    : null;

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

          {error && <p role="alert" className="mt-5 rounded-control bg-danger/10 px-4 py-3 text-body text-danger">{error}</p>}
          {params.password === 'updated' && <p role="status" className="mt-5 rounded-control bg-brand-soft px-4 py-3 text-body text-brand-ink">Senha atualizada. Entre com a nova senha.</p>}

          <form action={authenticate} className="mt-6 space-y-4">
            <Field label="E-mail" name="email" type="email" autoComplete="email" placeholder="voce@empresa.com" required />
            {/* The password recovery link sits below this field. */}
            <Field label="Senha" name="password" type="password" autoComplete="current-password" placeholder="Sua senha" required />
            <LoginSubmitButton />
          </form>
          <p className="mt-3 flex flex-wrap items-center justify-center gap-x-1 text-body text-ink-3">Ainda não tem conta? <Link className="inline-flex min-h-tap items-center px-1 font-semibold text-brand-ink" href="/cadastro">Criar minha empresa</Link></p>
          <p className="mt-2 border-t border-line pt-4 text-caption text-ink-3">Seu perfil e a troca de senha ficam disponíveis dentro da plataforma.</p>
        </div>
      </div>
    </section>
  </main>;
}
