'use client';

import { useEffect, useId, useRef, type ReactNode } from 'react';
import { XIcon } from '@phosphor-icons/react';

/**
 * A modal window: centred on a computer, rising from the bottom on a phone.
 * The native modal dialog keeps focus inside; focus goes back where it was on close.
 */
export function Sheet({ open, onClose, title, description, children }: {
  open: boolean;
  onClose: () => void;
  title: string;
  description?: ReactNode;
  children?: ReactNode;
}) {
  const dialog = useRef<HTMLDialogElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const id = useId();

  useEffect(() => {
    const element = dialog.current;
    if (!element || element.open === open) return;
    if (open) {
      opener.current = document.activeElement as HTMLElement | null;
      element.showModal();
    } else {
      element.close();
      opener.current?.focus();
    }
  }, [open]);

  return <dialog
    ref={dialog}
    data-ui="sheet"
    aria-labelledby={id}
    aria-describedby={description ? `${id}-description` : undefined}
    onCancel={(event) => { event.preventDefault(); onClose(); }}
    onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}
    className="ui-sheet"
  >
    <div className="ui-sheet-panel material-sheet max-h-[85dvh] w-full overflow-y-auto rounded-t-sheet px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-4 text-ink shadow-float md:w-[26rem] md:rounded-sheet md:pb-5">
      <div className="flex items-start justify-between gap-3">
        <h2 id={id} className="pt-2 text-headline font-semibold">{title}</h2>
        <button type="button" onClick={onClose} aria-label="Fechar" className="-mr-1.5 flex size-tap shrink-0 items-center justify-center rounded-full text-ink-3 hover:bg-surface-3 hover:text-ink desk:size-9">
          <XIcon size={18} weight="bold" aria-hidden="true" />
        </button>
      </div>
      {description ? <p id={`${id}-description`} className="mt-1 text-body text-ink-3">{description}</p> : null}
      {children}
    </div>
  </dialog>;
}
