import { AuthFrame } from '@/components/auth-frame';
import { SignupForm } from '@/components/signup-form';
import { pageAccount } from '@/lib/device-accounts';

export default async function SignupPage({ searchParams }: { searchParams: Promise<{ error?: string }> }) {
  const [{ error }, account] = await Promise.all([searchParams, pageAccount()]);
  return <AuthFrame eyebrow="Comece agora" title="Criar minha empresa" description="Crie sua conta. No próximo passo o Darwin vai conhecer o seu negócio.">
    <SignupForm error={error} submitLabel="Criar conta" signedIn={Boolean(account)} />
  </AuthFrame>;
}
