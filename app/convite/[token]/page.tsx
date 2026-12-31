import Link from 'next/link';

import { AuthFrame } from '@/components/auth-frame';
import { SignupForm } from '@/components/signup-form';
import { buttonClass } from '@/components/ui';
import { prisma } from '@/lib/db';
import { pageAccount } from '@/lib/device-accounts';

export default async function InvitePage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ error?: string }> }) {
  const [{ token }, { error }, account] = await Promise.all([params, searchParams, pageAccount()]);
  const organization = await prisma.organization.findUnique({ where: { inviteToken: token }, select: { name: true } });

  if (!organization) return <AuthFrame eyebrow="Convite" title="Link inválido" description="Este convite não existe mais. Peça um link novo para quem convidou você.">
    <Link className={buttonClass('primary', 'mt-6 w-full')} href="/login">Ir para o login</Link>
  </AuthFrame>;

  return <AuthFrame eyebrow="Você foi convidado" title={`Entrar na ${organization.name}`} description="Crie sua conta para trabalhar junto com a equipe.">
    <SignupForm inviteToken={token} error={error} submitLabel="Entrar na equipe" signedIn={Boolean(account)} />
  </AuthFrame>;
}
