'use client';

import { useEffect, useState } from 'react';
import { useRouter } from 'next/navigation';

/** Closing and reopening the day, shared by the Painel menu and the card in Relatórios. */
export function useDailyClose(initiallyClosed: boolean) {
  const router = useRouter();
  const [closed, setClosed] = useState(initiallyClosed);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => setClosed(initiallyClosed), [initiallyClosed]);

  async function send(method: 'POST' | 'DELETE', failure: string) {
    if (submitting) return false;
    setSubmitting(true);
    setError('');
    try {
      const response = await fetch('/api/reports', { method, headers: { Accept: 'application/json' } });
      const result = await response.json().catch(() => null) as { error?: string } | null;
      if (!response.ok) throw new Error(result?.error || failure);
      setClosed(method === 'POST');
      router.refresh();
      return true;
    } catch (cause) {
      setError(cause instanceof Error ? cause.message : failure);
      return false;
    } finally {
      setSubmitting(false);
    }
  }

  return {
    closed,
    submitting,
    error,
    clearError: () => setError(''),
    closeDay: () => closed ? Promise.resolve(false) : send('POST', 'Não foi possível fechar o dia. Tente novamente.'),
    reopenDay: () => closed ? send('DELETE', 'Não foi possível reabrir o dia. Tente novamente.') : Promise.resolve(false)
  };
}
