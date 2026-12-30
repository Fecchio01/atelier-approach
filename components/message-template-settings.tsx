'use client';

import { useId, useRef, useState, type FormEvent } from 'react';

import { fillMessage, messageFields, type MessageField, type MessageValues } from '@/lib/messages/fill';
import { BODY_MAX, NICHE_MAX, TITLE_MAX, type MessageTemplateView, type TemplateInput } from '@/lib/messages/input';
import { Button, Field, Group, Row, TextArea } from './ui';
import { Menu } from './ui/menu';
import { Sheet } from './ui/sheet';
import { useToast } from './ui/toast';

const offline = 'Sem conexão. Tente de novo.';
const failure = 'Não foi possível salvar. Tente de novo.';

async function save(url: string, method: 'POST' | 'PATCH', data: object) {
  const response = await fetch(url, { method, headers: { 'content-type': 'application/json' }, body: JSON.stringify(data) }).catch(() => { throw new Error(offline); });
  const payload = await response.json().catch(() => ({})) as { error?: string; template?: MessageTemplateView };
  if (!response.ok || !payload.template) throw new Error(payload.error ?? failure);
  return payload.template;
}

type Editing = { id: string | null } & TemplateInput;
const blank: Editing = { id: null, title: '', niche: '', body: '' };

/** The company's ready messages. Only owners and managers get this screen. */
export function MessageTemplateSettings({ initial, niches, example }: {
  initial: MessageTemplateView[];
  /** Niches already in the funnel, offered while typing. */
  niches: string[];
  /** What the preview fills the fields with. */
  example: MessageValues;
}) {
  const notify = useToast();
  const [templates, setTemplates] = useState(initial);
  const [editing, setEditing] = useState<Editing | null>(null);
  const [error, setError] = useState('');
  const [listError, setListError] = useState('');
  const [busy, setBusy] = useState(false);
  const body = useRef<HTMLTextAreaElement>(null);
  // Where the next field goes; at the end until the person has touched the text.
  const caret = useRef<[number, number] | null>(null);
  const listId = useId();

  const keep = (template: MessageTemplateView) => setTemplates((current) => current.some(({ id }) => id === template.id)
    ? current.map((item) => item.id === template.id ? template : item)
    : [...current, template]);

  function edit(next: Editing) {
    caret.current = null;
    setError('');
    setEditing(next);
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (!editing) return;
    const { id, title, niche, body: text } = editing;
    setBusy(true); setError('');
    try {
      keep(await save(id ? `/api/message-templates/${encodeURIComponent(id)}` : '/api/message-templates', id ? 'PATCH' : 'POST', { title, niche, body: text }));
      setEditing(null);
      notify({ message: 'Mensagem salva.' });
    } catch (problem) {
      setError((problem as Error).message);
    } finally {
      setBusy(false);
    }
  }

  async function archive(id: string, archived: boolean) {
    setListError('');
    try {
      keep(await save(`/api/message-templates/${encodeURIComponent(id)}`, 'PATCH', { archived }));
      notify(archived ? { message: 'Mensagem arquivada.', onUndo: () => void archive(id, false) } : { message: 'Mensagem recuperada.' });
    } catch (problem) {
      setListError((problem as Error).message);
    }
  }

  function insert(field: MessageField) {
    if (!editing) return;
    const [start, end] = caret.current ?? [editing.body.length, editing.body.length];
    const head = editing.body.slice(0, start);
    const token = `${head && !/[\s(]$/.test(head) ? ' ' : ''}{${field}}`;
    caret.current = [start + token.length, start + token.length];
    setEditing({ ...editing, body: head + token + editing.body.slice(end) });
    requestAnimationFrame(() => body.current?.setSelectionRange(...caret.current!));
  }

  const active = templates.filter(({ archived }) => !archived);
  const archived = templates.filter((template) => template.archived);
  const where = (niche: string) => niche || 'Todos os nichos';

  return <div className="space-y-section">
    {listError ? <p role="alert" className="rounded-card bg-danger/10 px-4 py-3 text-body text-danger">{listError}</p> : null}
    <Group title="Mensagens prontas" footer="Quem vende escolhe na ficha da empresa, ajusta o texto e abre o WhatsApp. Nada é enviado sozinho.">
      {active.length ? active.map((template) => <Row key={template.id} className="items-start">
        <div className="min-w-0 flex-1">
          <p className="text-body font-semibold text-ink [overflow-wrap:anywhere]">{template.title}</p>
          <p className="text-caption text-ink-3 [overflow-wrap:anywhere]">{where(template.niche)}</p>
          <p className="mt-1 line-clamp-2 text-caption text-ink-3 [overflow-wrap:anywhere]">{fillMessage(template.body, example)}</p>
        </div>
        <Menu label={`Opções de ${template.title}`} items={[
          { label: 'Editar', onSelect: () => edit(template) },
          { label: 'Arquivar', onSelect: () => void archive(template.id, true) }
        ]} />
      </Row>) : <Row><p className="text-body text-ink-3">Nenhuma mensagem ativa.</p></Row>}
    </Group>
    <Button variant="primary" className="w-full sm:w-auto" onClick={() => edit(blank)}>Nova mensagem</Button>
    {archived.length ? <Group title="Arquivadas">
      {archived.map((template) => <Row key={template.id} className="justify-between">
        <div className="min-w-0">
          <p className="text-body text-ink-2 [overflow-wrap:anywhere]">{template.title}</p>
          <p className="text-caption text-ink-3 [overflow-wrap:anywhere]">{where(template.niche)}</p>
        </div>
        <Button variant="quiet" aria-label={`Recuperar ${template.title}`} onClick={() => void archive(template.id, false)}>Recuperar</Button>
      </Row>)}
    </Group> : null}

    <Sheet open={editing !== null} onClose={() => setEditing(null)} title={editing?.id ? 'Editar mensagem' : 'Nova mensagem'}>
      {editing ? <form onSubmit={(event) => void submit(event)} className="mt-3 grid gap-4">
        <Field label="Nome da mensagem" value={editing.title} maxLength={TITLE_MAX} required onChange={(event) => setEditing({ ...editing, title: event.target.value })} />
        <Field label="Nicho" value={editing.niche} maxLength={NICHE_MAX} list={listId} hint="Vazio vale para todos os nichos." onChange={(event) => setEditing({ ...editing, niche: event.target.value })} />
        <datalist id={listId}>{niches.map((niche) => <option key={niche} value={niche} />)}</datalist>
        <div className="grid gap-2">
          <TextArea ref={body} label="Texto" rows={5} value={editing.body} maxLength={BODY_MAX} required
            onChange={(event) => { caret.current = [event.target.selectionStart, event.target.selectionEnd]; setEditing({ ...editing, body: event.target.value }); }}
            onSelect={(event) => { caret.current = [event.currentTarget.selectionStart, event.currentTarget.selectionEnd]; }} />
          <div role="group" aria-label="Inserir no texto" className="flex flex-wrap gap-2">
            {messageFields.map(({ key, label }) => <button key={key} type="button" aria-label={`Inserir ${label.toLowerCase()}`} onMouseDown={(event) => event.preventDefault()} onClick={() => insert(key)} className="min-h-tap rounded-full bg-surface-3 px-3 text-caption font-semibold text-ink hover:brightness-110 md:min-h-8">+ {label}</button>)}
          </div>
        </div>
        <div aria-live="polite">
          <p className="text-caption font-semibold text-ink-3">Como fica, com uma empresa de exemplo ({example.empresa})</p>
          <p data-testid="message-preview" className="mt-1 whitespace-pre-wrap rounded-card bg-surface-2 px-3 py-2.5 text-body text-ink [overflow-wrap:anywhere]">{fillMessage(editing.body, { ...example, nicho: editing.niche.trim().toLocaleLowerCase('pt-BR') || example.nicho }) || 'Escreva o texto para ver.'}</p>
        </div>
        {error ? <p role="alert" className="text-body text-danger">{error}</p> : null}
        <div className="grid grid-cols-2 gap-2">
          <Button onClick={() => setEditing(null)}>Cancelar</Button>
          <Button type="submit" variant="primary" disabled={busy}>{busy ? 'Salvando…' : 'Salvar'}</Button>
        </div>
      </form> : null}
    </Sheet>
  </div>;
}
