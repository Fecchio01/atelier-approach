'use client';

import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { AnimatePresence, motion } from 'motion/react';

import { springs } from '../motion-primitives';
import { Button } from '.';

type Notice = { message: string; onUndo?: () => void };

const ToastContext = createContext<(notice: Notice) => void>(() => undefined);

/** `const notify = useToast(); notify({ message, onUndo })` */
export const useToast = () => useContext(ToastContext);

const lifetime = 7000;

/** Lives in the app layout, so a notice outlives the screen that sent it being refreshed. */
export function ToastProvider({ children }: { children: ReactNode }) {
  const [notice, setNotice] = useState<(Notice & { id: number }) | null>(null);
  const [held, setHeld] = useState(false);
  // Everything outside an open modal window is inert, so the notice goes inside it.
  const [host, setHost] = useState<Element | null>(null);
  useEffect(() => {
    const modal = notice ? [...document.querySelectorAll('dialog:modal')].pop() ?? null : null;
    setHost(modal);
    const release = () => setHost(null);
    modal?.addEventListener('close', release);
    return () => modal?.removeEventListener('close', release);
  }, [notice]);

  const notify = useCallback((next: Notice) => { setHeld(false); setNotice({ ...next, id: Date.now() }); }, []);

  useEffect(() => {
    if (!notice || held) return;
    const timer = window.setTimeout(() => setNotice(null), lifetime);
    return () => window.clearTimeout(timer);
  }, [notice, held]);

  const region = (
    <div role="status" aria-live="polite" className="pointer-events-none fixed inset-x-0 bottom-[calc(env(safe-area-inset-bottom)+6rem)] z-50 flex justify-center px-3 md:bottom-6">
      <AnimatePresence mode="popLayout">
        {notice ? <motion.div
          key={notice.id}
          initial={{ opacity: 0, y: 16 }}
          animate={{ opacity: 1, y: 0 }}
          exit={{ opacity: 0, y: 16 }}
          transition={springs.ui}
          onPointerEnter={() => setHeld(true)}
          onPointerLeave={() => setHeld(false)}
          onFocus={() => setHeld(true)}
          onBlur={() => setHeld(false)}
          className="material-sheet pointer-events-auto flex min-h-14 max-w-md items-center gap-3 rounded-card py-1.5 pl-4 pr-1.5 text-body text-ink shadow-float"
        >
          <span className="min-w-0 py-1">{notice.message}</span>
          {notice.onUndo ? <Button variant="quiet" onClick={() => { setNotice(null); notice.onUndo!(); }}>Desfazer</Button> : null}
        </motion.div> : null}
      </AnimatePresence>
    </div>
  );

  return <ToastContext.Provider value={notify}>
    {children}
    {host ? createPortal(region, host) : region}
  </ToastContext.Provider>;
}
