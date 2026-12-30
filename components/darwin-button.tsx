'use client';

import { DarwinAvatar } from './darwin-avatar';
import { darwinStatus, useDarwinPresence } from './darwin-presence';

/** Darwin outside his own screen: an icon that opens the conversation, with a dot when he has news. */
export function DarwinButton({ className = '', onOpen }: { className?: string; onOpen?: () => void }) {
  const { mode } = useDarwinPresence();
  return <button
    type="button"
    aria-label={`Abrir conversa com Darwin. ${darwinStatus[mode]}`}
    title={`Darwin: ${darwinStatus[mode]}`}
    aria-haspopup="dialog"
    onClick={() => {
      onOpen?.();
      window.dispatchEvent(new Event('atelier:open-darwin'));
    }}
    className={`relative flex size-tap shrink-0 items-center justify-center rounded-full text-brand-ink hover:bg-surface-2 ${className}`}
  >
    <DarwinAvatar size={26} />
    {mode !== 'idle' ? <span aria-hidden="true" className={`absolute right-1 top-1 size-2.5 rounded-full ${mode === 'attention' ? 'bg-warning' : mode === 'paused' ? 'bg-ink-4' : 'bg-brand'}`} /> : null}
  </button>;
}
