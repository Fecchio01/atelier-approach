import type { Metadata } from 'next';
import { redirect } from 'next/navigation';

import { AuthFrame } from '@/components/auth-frame';
import { ResetPasswordForm } from '@/components/reset-password-form';
import { emailSettings } from '@/lib/email';

import { checkResetCode, saveNewPassword } from './actions';

// The settings are read on each visit, not when the system is built.
export const dynamic = 'force-dynamic';
export const metadata: Metadata = { title: 'Criar senha nova', robots: { index: false, follow: false }, referrer: 'no-referrer' };

export default function ResetPasswordPage() {
  if (!emailSettings()) redirect('/login');
  return <AuthFrame eyebrow="Recuperar acesso" title="Criar senha nova" description="Ao salvar, todos os aparelhos saem da conta e você entra com a senha nova.">
    <ResetPasswordForm check={checkResetCode} save={saveNewPassword} />
  </AuthFrame>;
}
