'use client';

import { useEffect } from 'react';
import { usePathname } from 'next/navigation';

const CHECK_INTERVAL_MS = 15_000;

/** Leaves the page as soon as the person loses access, even without a click. */
export function SessionGuard() {
  const pathname = usePathname();

  useEffect(() => {
    async function check() {
      if (document.visibilityState !== 'visible') return;
      try {
        const response = await fetch('/api/session', { cache: 'no-store', redirect: 'manual' });
        // Signed out elsewhere: the middleware answers with a redirect instead of 401.
        if (response.status === 401 || response.type === 'opaqueredirect') window.location.replace('/login');
      } catch {
        // Offline is not a loss of access; the next check decides.
      }
    }

    void check();
    const intervalId = window.setInterval(() => void check(), CHECK_INTERVAL_MS);
    document.addEventListener('visibilitychange', check);
    window.addEventListener('pageshow', check);
    return () => {
      window.clearInterval(intervalId);
      document.removeEventListener('visibilitychange', check);
      window.removeEventListener('pageshow', check);
    };
  }, [pathname]);

  return null;
}
