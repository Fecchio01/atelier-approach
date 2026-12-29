'use client';

import { useEffect, useState, type FormEvent } from 'react';

import { discardNoteLimit, discardReasonLabels, discardReasons, type Discard } from '@/lib/discard-reasons';
import { Button, Field } from './ui';
import { Sheet } from './ui/sheet';

/** Asked wherever a company is discarded: one tap chooses and concludes; only "Outro" opens a field. */
export function DiscardReasonSheet({ name, onChoose, onClose }: {
  /** The company being discarded; the sheet is closed without one. */
  name: string | null;
  onChoose: (discard: Discard) => void;
  onClose: () => void;
}) {
  const [other, setOther] = useState(false);
  const [note, setNote] = useState('');
  useEffect(() => { if (name === null) { setOther(false); setNote(''); } }, [name]);

  function submitOther(event: FormEvent) {
    event.preventDefault();
    onChoose({ reason: 'OTHER', note: note.trim() || null });
  }

  return <Sheet open={name !== null} onClose={onClose} title="Descartar empresa do funil?" description={<span className="[overflow-wrap:anywhere]">{name} vai para a Lixeira, com o histórico guardado. Qual é o motivo?</span>}>
    <ul className="mt-4 rounded-card bg-surface-2 px-1">
      {discardReasons.map((reason) => <li key={reason} className="border-t border-line first:border-t-0">
        <button type="button" aria-expanded={reason === 'OTHER' ? other : undefined} onClick={() => reason === 'OTHER' ? setOther(true) : onChoose({ reason, note: null })} className="flex min-h-12 w-full items-center rounded-control px-3 text-left text-body font-semibold hover:bg-surface-3">
          {discardReasonLabels[reason]}
        </button>
      </li>)}
    </ul>
    {other ? <form onSubmit={submitOther} className="mt-3 grid gap-3">
      <Field label="Qual motivo? (opcional)" autoFocus value={note} maxLength={discardNoteLimit} onChange={(event) => setNote(event.target.value)} />
      <Button type="submit" variant="danger">Descartar empresa</Button>
    </form> : null}
    <Button variant="quiet" onClick={onClose} className="mt-2 w-full">Cancelar</Button>
  </Sheet>;
}
