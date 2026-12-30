'use client';

import { createContext, useContext, useState, type ReactNode } from 'react';
import type { DarwinMode } from './darwin-companion';

/** A pause has no animation of its own; it only needs to be named. */
type PresenceMode = DarwinMode | 'paused';

type DarwinPresence = {
  mode: PresenceMode;
  setMode: (mode: PresenceMode) => void;
};

const DarwinPresenceContext = createContext<DarwinPresence>({
  mode: 'idle',
  setMode: () => undefined
});

export function DarwinPresenceProvider({ children }: { children: ReactNode }) {
  const [mode, setMode] = useState<PresenceMode>('idle');
  return <DarwinPresenceContext.Provider value={{ mode, setMode }}>{children}</DarwinPresenceContext.Provider>;
}

export function useDarwinPresence() {
  return useContext(DarwinPresenceContext);
}

export const darwinStatus: Record<PresenceMode, string> = {
  paused: 'Pesquisa pausada',
  idle: 'Pronto para ajudar',
  queued: 'Pesquisa na fila',
  thinking: 'Pensando…',
  working: 'Pesquisando…',
  attention: 'Com erro: preciso da sua atenção',
  complete: 'Pesquisa concluída'
};
