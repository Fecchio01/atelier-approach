'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import { CheckIcon, WarningCircleIcon } from '@phosphor-icons/react';
import { DarwinAvatar } from './darwin-avatar';

export type DarwinMode = 'idle' | 'queued' | 'thinking' | 'working' | 'attention' | 'complete';

type SceneRenderer = typeof import('./darwin-model-scene').DarwinModelScene;

/** Loads the real 3D Darwin only when the companion can be seen. */
export function DarwinCompanion({ mode = 'idle', size = 88, className = '', active = true, fill = false }: {
  mode?: DarwinMode;
  size?: number;
  className?: string;
  active?: boolean;
  fill?: boolean;
}) {
  const rootRef = useRef<HTMLSpanElement>(null);
  const [inView, setInView] = useState(false);
  const [Scene, setScene] = useState<SceneRenderer | null>(null);
  const [failed, setFailed] = useState(false);
  const handleUnavailable = useCallback(() => setFailed(true), []);

  useEffect(() => {
    const root = rootRef.current;
    if (!root || !active || failed) return;

    if (!('IntersectionObserver' in window)) {
      setInView(true);
      return;
    }

    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) {
        setInView(true);
        observer.disconnect();
      }
    }, { rootMargin: '120px' });
    observer.observe(root);
    return () => observer.disconnect();
  }, [active, failed]);

  useEffect(() => {
    if (!inView || !active || Scene || failed) return;
    // The still drawing stays for whoever asked for less motion or has no 3D.
    if (window.matchMedia('(prefers-reduced-motion: reduce)').matches || !hasWebGL()) return;
    let cancelled = false;
    const load = () => void import('./darwin-model-scene').then((module) => {
      if (!cancelled) setScene(() => module.DarwinModelScene);
    }).catch((error: unknown) => {
      if (process.env.NODE_ENV === 'development') console.error('[Darwin] Não foi possível carregar o componente 3D.', error);
      if (!cancelled) setFailed(true);
    });
    // The list comes first: the model is fetched once the page is idle.
    const idle = 'requestIdleCallback' in window ? window.requestIdleCallback(load, { timeout: 2000 }) : null;
    const timer = idle === null ? globalThis.setTimeout(load, 400) : null;
    return () => {
      cancelled = true;
      if (idle !== null) window.cancelIdleCallback(idle);
      if (timer !== null) globalThis.clearTimeout(timer);
    };
  }, [Scene, active, failed, inView]);

  const still = <DarwinAvatar size={Math.round(size * 0.64)} className="text-brand-ink" />;

  return <span
    ref={rootRef}
    aria-hidden="true"
    className={`relative inline-flex shrink-0 items-center justify-center overflow-visible ${className}`}
    style={{ width: fill ? '100%' : size, height: fill ? '100%' : size }}
  >
    {Scene && active && inView && !failed ? <Scene mode={mode} onUnavailable={handleUnavailable} /> : still}
    {mode === 'attention' ? <span className="absolute bottom-1 right-1 flex size-5 items-center justify-center rounded-full bg-warning text-canvas ring-2 ring-canvas"><WarningCircleIcon size={14} weight="fill" /></span> : null}
    {mode === 'complete' ? <span className="absolute bottom-1 right-1 flex size-5 items-center justify-center rounded-full bg-brand text-on-brand ring-2 ring-canvas"><CheckIcon size={13} weight="bold" /></span> : null}
  </span>;
}

function hasWebGL() {
  try {
    const context = document.createElement('canvas').getContext('webgl2');
    context?.getExtension('WEBGL_lose_context')?.loseContext();
    return Boolean(context);
  } catch {
    return false;
  }
}
