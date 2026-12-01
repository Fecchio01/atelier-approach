'use client';

import { useEffect, useRef } from 'react';
import { useRouter } from 'next/navigation';

export function DashboardSharedSync({ version }: { version: string }) {
  const router = useRouter();
  const versionRef = useRef(version);

  useEffect(() => {
    versionRef.current = version;
  }, [version]);

  useEffect(() => {
    let stopped = false;

    async function checkForSharedChanges() {
      if (document.visibilityState !== 'visible') return;
      try {
        const response = await fetch('/api/crm/board-version', { cache: 'no-store' });
        if (!response.ok) return;
        const payload = await response.json() as { version?: unknown };
        if (stopped || typeof payload.version !== 'string' || payload.version === versionRef.current) return;
        versionRef.current = payload.version;
        router.refresh();
      } catch {
        // Falhas temporárias de polling não devem interromper o painel.
      }
    }

    const intervalId = window.setInterval(() => void checkForSharedChanges(), 12_000);
    document.addEventListener('visibilitychange', checkForSharedChanges);
    return () => {
      stopped = true;
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', checkForSharedChanges);
    };
  }, [router]);

  return null;
}
