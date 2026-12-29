import { useCallback, useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from 'react';

import { edgeScrollStep } from '@/lib/crm-move';

/** A finger must rest this long before a card comes loose, so that swiping still scrolls. */
const holdMs = 280;
const settle = { duration: 240, easing: 'cubic-bezier(0.32, 0.72, 0, 1)' };

type Session = {
  id: string;
  pointerId: number;
  touch: boolean;
  card: HTMLElement;
  start: { x: number; y: number };
  point: { x: number; y: number };
  /** Where inside the card the person took hold of it. */
  grab: { x: number; y: number };
  width: number;
  ghost: HTMLElement | null;
  over: Element | null;
  timer: number;
  frame: number;
  stop: () => void;
};

const reducedMotion = () => window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false;

/**
 * Drags a card to any element marked with `data-drop-stage`. Nothing re-renders while the pointer
 * moves: the copy that follows it is positioned straight on the DOM.
 */
export function useCardDrag(onDrop: (id: string, stage: string) => void) {
  const [draggingId, setDraggingId] = useState<string | null>(null);
  const session = useRef<Session | null>(null);
  const root = useRef<HTMLDivElement>(null);
  const scroller = useRef<HTMLDivElement>(null);
  const swallowClick = useRef(false);
  const drop = useRef(onDrop);
  drop.current = onDrop;

  /** `held`: the button or finger is still down, so its click is yet to come. */
  const finish = useCallback((commit: boolean, held = false) => {
    const current = session.current;
    if (!current) return;
    session.current = null;
    current.stop();
    const { ghost, card, over, id } = current;
    if (!ghost) return;
    swallowClick.current = true;
    const allowClicks = () => window.setTimeout(() => { swallowClick.current = false; }, 0);
    if (held) window.addEventListener('pointerup', allowClicks, { once: true });
    else allowClicks();
    over?.removeAttribute('data-over');
    scroller.current?.removeAttribute('data-dragging');
    setDraggingId(null);
    const stage = commit ? over?.getAttribute('data-drop-stage') : null;
    if (stage) drop.current(id, stage);

    // Lands where the card ended up, which is its old place when nothing moved.
    requestAnimationFrame(() => requestAnimationFrame(() => {
      const landed = root.current?.querySelector<HTMLElement>(`[data-card="${CSS.escape(id)}"]`) ?? null;
      const target = landed?.getBoundingClientRect();
      const release = () => {
        ghost.remove();
        card.style.opacity = '';
        if (landed) landed.style.opacity = '';
      };
      if (!target?.width || reducedMotion() || !ghost.animate) return release();
      landed!.style.opacity = '0';
      ghost.animate([{ translate: ghost.style.translate, scale: ghost.style.scale || '1' }, { translate: `${target.left}px ${target.top}px`, scale: '1' }], settle)
        .finished.then(release, release);
    }));
  }, []);

  const follow = useCallback(() => {
    const current = session.current;
    if (!current?.ghost) return;
    const { point, grab, ghost } = current;
    // `translate` and `scale` rather than `transform`, so that shrinking does not move the card away.
    ghost.style.translate = `${point.x - grab.x}px ${point.y - grab.y}px`;
    const over = document.elementFromPoint(point.x, point.y)?.closest('[data-drop-stage]') ?? null;
    if (over === current.over) return;
    current.over?.removeAttribute('data-over');
    over?.setAttribute('data-over', 'true');
    current.over = over;
    // Shrinks around the grabbed point over the small targets, so they stay visible.
    ghost.style.scale = over?.closest('[data-drop-bar]') ? '0.5' : '1';
  }, []);

  /** Keeps the board and the page moving while the card is held near an edge. */
  const autoScroll = useCallback(() => {
    const current = session.current;
    if (!current?.ghost) return;
    const { x, y } = current.point;
    if (!current.over?.closest('[data-drop-bar]')) {
      const board = scroller.current;
      const box = board?.getBoundingClientRect();
      if (board && box && y >= box.top && y <= box.bottom) {
        board.scrollLeft += edgeScrollStep(x, Math.max(box.left, 0), Math.min(box.right, window.innerWidth), 56);
      }
      // The phone layout keeps a floating bar at the bottom.
      const step = edgeScrollStep(y, 0, window.innerHeight - (window.innerWidth < 768 ? 96 : 0), 72);
      if (step) window.scrollBy(0, step);
      follow();
    }
    current.frame = requestAnimationFrame(autoScroll);
  }, [follow]);

  const lift = useCallback(() => {
    const current = session.current;
    if (!current || current.ghost || !root.current) return;
    const ghost = current.card.cloneNode(true) as HTMLElement;
    for (const node of [ghost, ...ghost.querySelectorAll('*')]) for (const name of ['id', 'data-card', 'data-lead-id']) node.removeAttribute(name);
    ghost.setAttribute('aria-hidden', 'true');
    ghost.setAttribute('inert', '');
    ghost.setAttribute('data-testid', 'crm-drag-ghost');
    Object.assign(ghost.style, { position: 'fixed', left: '0', top: '0', margin: '0', width: `${current.width}px`, zIndex: '60', pointerEvents: 'none', transition: reducedMotion() ? '' : 'scale 160ms ease' });
    ghost.style.transformOrigin = `${current.grab.x}px ${current.grab.y}px`;
    ghost.classList.add('shadow-float', 'ring-2', 'ring-brand-ink');
    root.current.appendChild(ghost);
    current.ghost = ghost;
    current.card.style.opacity = '0.35';
    // Snapping would fight the automatic scroll.
    scroller.current?.setAttribute('data-dragging', 'true');
    if (current.touch) navigator.vibrate?.(8);
    window.getSelection()?.removeAllRanges();
    setDraggingId(current.id);
    follow();
    current.frame = requestAnimationFrame(autoScroll);
  }, [autoScroll, follow]);

  const onPointerDown = useCallback((event: ReactPointerEvent<HTMLElement>, id: string) => {
    if (session.current || event.button !== 0 || (event.target as Element).closest('[data-no-drag]')) return;
    const card = event.currentTarget;
    const box = card.getBoundingClientRect();
    const touch = event.pointerType === 'touch';

    const move = (next: PointerEvent) => {
      const current = session.current;
      if (!current || next.pointerId !== current.pointerId) return;
      current.point = { x: next.clientX, y: next.clientY };
      if (current.ghost) return follow();
      const distance = Math.hypot(next.clientX - current.start.x, next.clientY - current.start.y);
      // A finger that moves before the hold ends is scrolling.
      if (current.touch) { if (distance > 8) finish(false); }
      else if (distance > 6) lift();
    };
    const up = (next: PointerEvent) => { if (next.pointerId === session.current?.pointerId) finish(true); };
    const cancel = (next: PointerEvent) => { if (next.pointerId === session.current?.pointerId) finish(false); };
    const key = (next: KeyboardEvent) => {
      if (next.key !== 'Escape' || !session.current?.ghost) return;
      next.preventDefault();
      next.stopPropagation();
      finish(false, true);
    };
    const menu = (next: Event) => { if (touch) next.preventDefault(); };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', cancel);
    window.addEventListener('keydown', key, true);
    window.addEventListener('contextmenu', menu);

    session.current = {
      id, card, touch,
      pointerId: event.pointerId,
      start: { x: event.clientX, y: event.clientY },
      point: { x: event.clientX, y: event.clientY },
      grab: { x: event.clientX - box.left, y: event.clientY - box.top },
      width: box.width,
      ghost: null,
      over: null,
      timer: touch ? window.setTimeout(lift, holdMs) : 0,
      frame: 0,
      stop() {
        window.clearTimeout(this.timer);
        cancelAnimationFrame(this.frame);
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', up);
        window.removeEventListener('pointercancel', cancel);
        window.removeEventListener('keydown', key, true);
        window.removeEventListener('contextmenu', menu);
      }
    };
  }, [finish, follow, lift]);

  useEffect(() => {
    const element = root.current;
    // Registered up front and not passive: once a card is in hand the page must not scroll under it.
    const hold = (event: TouchEvent) => { if (session.current?.ghost) event.preventDefault(); };
    element?.addEventListener('touchmove', hold, { passive: false });
    return () => {
      element?.removeEventListener('touchmove', hold);
      session.current?.ghost?.remove();
      session.current?.stop();
      session.current = null;
    };
  }, []);

  return { root, scroller, draggingId, onPointerDown, swallowClick };
}
