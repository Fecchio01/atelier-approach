'use client';

import { openAccountsEvent } from '@/lib/account-page';

export const openAccounts = () => window.dispatchEvent(new Event(openAccountsEvent));

/** For places that are not forms: posts one, so the browser opens a new page with the answer. */
export function postAccountAction(action: string, from: string, account?: string) {
  const form = document.createElement('form');
  form.method = 'post';
  form.action = '/api/accounts';
  for (const [name, value] of Object.entries({ action, from, ...(account ? { account } : {}) })) {
    const field = document.createElement('input');
    field.type = 'hidden';
    field.name = name;
    field.value = value;
    form.append(field);
  }
  document.body.append(form);
  form.submit();
}
