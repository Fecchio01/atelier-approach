import Link from 'next/link';

import { AuthFrame } from '@/components/auth-frame';
import { SignupForm } from '@/components/signup-form';
import { prisma } from '@/lib/db';

export default async function InvitePage({ params, searchParams }: { params: Promise<{ token: string }>; searchParams: Promise<{ error?: string }> }) {
  const [{ token }, { error }] = await Promise.all([params, searchParams]);
  const organization = await prisma.organization.findUnique({ where: { inviteToken: token }, select: { name: true } });

  if (!organization) return <AuthFrame eyebrow="Convite" title="Link inválido" description="Este convite não existe mais. Peça um link novo para quem convidou você.">
    <Link className="mt-6 inline-block font-semibold text-[var(--atelier-green)]" href="/login">Ir para o login</Link>
  </AuthFrame>;

  return <AuthFrame eyebrow="Você foi convidado" title={`Entrar na ${organization.name}`} description="Crie sua conta para trabalhar junto com a equipe.">
    <SignupForm inviteToken={token} error={error} submitLabel="Entrar na equipe" />
  </AuthFrame>;
}
