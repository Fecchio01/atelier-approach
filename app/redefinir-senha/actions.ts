'use server';

import { redirect } from 'next/navigation';
import { after } from 'next/server';

import { isResetCodeValid, resetPassword } from '@/lib/password-reset';

/** Only looks: the link is spent by saving a password, never by opening the page. */
export async function checkResetCode(code: string) {
  return isResetCodeValid(String(code));
}

export async function saveNewPassword(_state: 'invalid' | 'password' | null, formData: FormData) {
  const result = await resetPassword(String(formData.get('code') ?? ''), String(formData.get('password') ?? ''), after);
  if (result === 'ok') redirect('/login?password=updated');
  return result;
}
