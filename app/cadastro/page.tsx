import { AuthFrame } from '@/components/auth-frame';
import { SignupForm } from '@/components/signup-form';

export default async function SignupPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const { error } = await searchParams;
  return <AuthFrame eyebrow="Comece agora" title="Criar minha empresa" description="Crie sua conta. No próximo passo o Darwin vai conhecer o seu negócio.">
    <SignupForm error={error} submitLabel="Criar conta" />
  </AuthFrame>;
}
