'use client';

import { useEffect } from 'react';

/**
 * Tells the server that a person is looking: only a browser that runs the page and keeps it on
 * screen for a moment sends it, which link previews of messaging apps never do.
 */
export function OpenedSignal() {
  useEffect(() => {
    let timer: number | undefined;
    let sent = false;
    const look = () => {
      window.clearTimeout(timer);
      if (sent || document.visibilityState !== 'visible') return;
      timer = window.setTimeout(() => {
        sent = true;
        void fetch(`${window.location.pathname.replace(/\/$/, '')}/aberta`, { method: 'POST', keepalive: true }).catch(() => {});
      }, 1000);
    };
    look();
    document.addEventListener('visibilitychange', look);
    return () => { window.clearTimeout(timer); document.removeEventListener('visibilitychange', look); };
  }, []);
  return null;
}
