'use client';

import { Fragment, useEffect, useId, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode } from 'react';
import { AnimatePresence, motion } from 'motion/react';
import { CheckIcon, DotsThreeIcon } from '@phosphor-icons/react';

import { springs } from '../motion-primitives';

export type MenuItem = {
  label: string;
  onSelect: () => void;
  /** Set on every item of an exclusive choice; the chosen one gets a check mark. */
  checked?: boolean;
  danger?: boolean;
  /** Starts a named part of the menu, above this item. */
  heading?: string;
};

// Room kept free for the floating bar of the phone layout.
const bottomReserve = 96;

/** The ••• button: what is used now and then, one touch away. */
export function Menu({ label, items, icon, triggerClassName, disabled }: {
  label: string;
  items: MenuItem[];
  icon?: ReactNode;
  /** For a trigger that shows words instead of being a round icon. */
  triggerClassName?: string;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [place, setPlace] = useState<{ top?: number; bottom?: number; right: number; maxHeight?: number }>({ right: 0 });
  const trigger = useRef<HTMLButtonElement>(null);
  const list = useRef<HTMLDivElement>(null);
  const id = useId();

  const choices = () => [...(list.current?.querySelectorAll<HTMLButtonElement>('[role^=menuitem]') ?? [])];
  const close = (restore = true) => {
    setOpen(false);
    if (restore) trigger.current?.focus();
  };

  function toggle() {
    const box = trigger.current!.getBoundingClientRect();
    const right = Math.max(8, document.documentElement.clientWidth - box.right);
    const height = items.length * 44 + items.filter((item) => item.heading).length * 30 + 16;
    const below = window.innerHeight - bottomReserve - box.bottom;
    // Opens downwards when it fits, otherwise to the roomier side and scrolls inside.
    setPlace(height < below || below >= box.top
      ? { top: box.bottom + 4, right, maxHeight: Math.max(below, 160) }
      : { bottom: window.innerHeight - box.top + 4, right, maxHeight: box.top - 12 });
    setOpen((current) => !current);
  }

  useLayoutEffect(() => {
    if (!open) return;
    const all = choices();
    (all.find((item) => item.getAttribute('aria-checked') === 'true') ?? all[0])?.focus({ preventScroll: true });
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const dismiss = () => setOpen(false);
    // The event of a scroll that ended before the menu opened may only arrive now: it moved nothing.
    const openedAt = window.scrollY;
    const scrolled = () => { if (window.scrollY !== openedAt) dismiss(); };
    const outside = (event: PointerEvent) => {
      const target = event.target as Node;
      if (!list.current?.contains(target) && !trigger.current?.contains(target)) dismiss();
    };
    window.addEventListener('pointerdown', outside);
    window.addEventListener('resize', dismiss);
    window.addEventListener('scroll', scrolled);
    return () => {
      window.removeEventListener('pointerdown', outside);
      window.removeEventListener('resize', dismiss);
      window.removeEventListener('scroll', scrolled);
    };
  }, [open]);

  function handleKeyDown(event: KeyboardEvent) {
    if (event.key === 'Escape') { event.preventDefault(); event.stopPropagation(); close(); return; }
    // Focus goes back first, so that Tab carries on from the trigger.
    if (event.key === 'Tab') { close(); return; }
    const all = choices();
    const at = all.indexOf(document.activeElement as HTMLButtonElement);
    const next = { ArrowDown: at + 1, ArrowUp: at - 1, Home: 0, End: all.length - 1 }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    all[(next + all.length) % all.length]?.focus();
  }

  return <>
    <button ref={trigger} type="button" aria-label={label} aria-haspopup="menu" aria-expanded={open} aria-controls={open ? id : undefined} disabled={disabled} onClick={toggle} className={triggerClassName ?? 'flex size-tap shrink-0 items-center justify-center rounded-full text-ink-3 hover:bg-surface-2 hover:text-ink desk:size-9'}>
      {icon ?? <DotsThreeIcon size={22} weight="bold" aria-hidden="true" />}
    </button>
    <AnimatePresence>
      {open ? <motion.div
        ref={list}
        id={id}
        role="menu"
        aria-label={label}
        onKeyDown={handleKeyDown}
        initial={{ opacity: 0, scale: 0.9 }}
        animate={{ opacity: 1, scale: 1 }}
        exit={{ opacity: 0, scale: 0.95 }}
        transition={springs.ui}
        style={{ ...place, transformOrigin: place.top === undefined ? 'bottom right' : 'top right' }}
        className="material-sheet fixed z-50 w-64 max-w-[calc(100vw-1rem)] overflow-y-auto overscroll-contain rounded-card p-1.5 shadow-float"
      >
        {items.map((item) => <Fragment key={item.label}>
          {item.heading ? <p role="presentation" className="px-3 pb-1 pt-2 text-caption font-semibold text-ink-3">{item.heading}</p> : null}
          <button
          type="button"
          role={item.checked === undefined ? 'menuitem' : 'menuitemradio'}
          aria-checked={item.checked}
          tabIndex={-1}
          onClick={() => { close(); item.onSelect(); }}
          className={`flex min-h-tap w-full items-center justify-between gap-3 rounded-control px-3 text-left text-body hover:bg-surface-3 focus-visible:bg-surface-3 desk:min-h-9 ${item.danger ? 'mt-1.5 text-danger' : 'text-ink'}`}
        >
          {item.label}
          {item.checked ? <CheckIcon size={16} weight="bold" aria-hidden="true" className="text-brand-ink" /> : null}
          </button>
        </Fragment>)}
      </motion.div> : null}
    </AnimatePresence>
  </>;
}
