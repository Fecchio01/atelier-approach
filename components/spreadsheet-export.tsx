'use client';

import { useEffect, useRef, useState } from 'react';

import { exportEvent, type ExportKind, type ExportRequested } from '@/lib/export-request';
import { Button } from './ui';
import { Sheet } from './ui/sheet';
import { useToast } from './ui/toast';

const nothing: Record<ExportKind, string> = {
  companies: 'Nada para exportar: nenhuma empresa com a busca e o filtro atuais.',
  sales: 'Nada para exportar: nenhuma venda no ciclo atual.',
  report: 'Nada para exportar: nada aconteceu neste período.'
};

type Window = { name: 'closed' } | { name: 'ready'; file: File; canShare: boolean } | { name: 'failed'; message: string; request: ExportRequested };

function fileName(response: Response) {
  const encoded = /filename\*=UTF-8''([^;]+)/.exec(response.headers.get('content-disposition') ?? '')?.[1];
  return encoded ? decodeURIComponent(encoded) : 'planilha.csv';
}

function download(file: File) {
  const address = URL.createObjectURL(file);
  const link = document.createElement('a');
  link.href = address;
  link.download = file.name;
  document.body.append(link);
  link.click();
  link.remove();
  // Some browsers only start reading after the click has returned.
  window.setTimeout(() => URL.revokeObjectURL(address), 60_000);
}

/** Prepares the file asked by any screen and hands it over without leaving that screen. */
export function SpreadsheetExport() {
  const notify = useToast();
  const [view, setView] = useState<Window>({ name: 'closed' });
  const busy = useRef(false);

  function fail(request: ExportRequested, message: string) {
    notify(null);
    setView({ name: 'failed', request, message });
  }

  async function prepare(request: ExportRequested) {
    if (busy.current) return;
    busy.current = true;
    setView({ name: 'closed' });
    notify({ message: 'Preparando a planilha…' });
    try {
      const response = await fetch('/api/export', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ ...request.filters, kind: request.kind }) });
      if (response.status === 204) return notify({ message: nothing[request.kind] });
      // A session that ended answers with the sign-in page instead of the file.
      if (!response.ok || !response.headers.get('content-type')?.startsWith('text/csv')) {
        const { error } = await response.json().catch(() => ({})) as { error?: string };
        return fail(request, error ?? 'Não consegui preparar a planilha. Tente de novo.');
      }
      const file = new File([await response.blob()], fileName(response), { type: 'text/csv' });
      // On a phone, and above all in the installed app, the share sheet saves without leaving the screen.
      const share = window.matchMedia('(pointer: coarse)').matches && Boolean(navigator.canShare?.({ files: [file] }));
      if (share) {
        notify(null);
        return setView({ name: 'ready', file, canShare: true });
      }
      download(file);
      notify({ message: `Planilha baixada: ${file.name}` });
    } catch {
      fail(request, 'Sem conexão: não consegui preparar a planilha.');
    } finally {
      busy.current = false;
    }
  }

  const latest = useRef(prepare);
  latest.current = prepare;
  useEffect(() => {
    const asked = (event: Event) => void latest.current((event as CustomEvent<ExportRequested>).detail);
    window.addEventListener(exportEvent, asked);
    return () => window.removeEventListener(exportEvent, asked);
  }, []);

  // Sharing has to start from a tap of its own: the one that asked for the file is long gone.
  async function share(file: File) {
    try {
      await navigator.share({ files: [file] });
      setView({ name: 'closed' });
    } catch (error) {
      if ((error as Error).name !== 'AbortError') setView({ name: 'ready', file, canShare: false });
    }
  }

  const close = () => setView({ name: 'closed' });
  return <Sheet
    open={view.name !== 'closed'}
    onClose={close}
    title={view.name === 'failed' ? 'A planilha não saiu' : 'Planilha pronta'}
    description={view.name === 'failed' ? <span role="alert">{view.message}</span> : view.name === 'ready' ? <span className="[overflow-wrap:anywhere]">{view.file.name}</span> : undefined}
  >
    <div className="mt-5 grid">
      {view.name === 'failed' ? <Button variant="primary" onClick={() => void prepare(view.request)}>Tentar de novo</Button> : null}
      {view.name === 'ready' ? view.canShare
        ? <Button variant="primary" onClick={() => void share(view.file)}>Salvar ou compartilhar</Button>
        : <Button variant="primary" onClick={() => { download(view.file); close(); }}>Baixar arquivo</Button> : null}
    </div>
  </Sheet>;
}
