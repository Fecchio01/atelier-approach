'use client';

import { useState } from 'react';
import { CopyIcon, LinkIcon, WhatsappLogoIcon } from '@phosphor-icons/react';

import { contactProps } from '@/lib/contact-outcome';
import type { ProposalLinkView } from '@/lib/proposals/link';
import { openedLabel, whenLabel } from '@/lib/proposals/link-labels';
import { day } from '@/lib/proposals/input';
import { Button, buttonClass, Spinner, TextArea } from './ui';
import { useToast } from './ui/toast';

export type ProposalContact = {
  leadId: string;
  name: string;
  /** The customer's WhatsApp, when the record has one; without it, WhatsApp asks whom to send to. */
  whatsapp: string | null;
  /** Won or discarded: sending does not ask "Como foi?". */
  closed: boolean;
};

/** The public address of one version: make, copy, send, follow and turn off. */
export function ProposalLinkControls({ url, link, ready, primary, companyName, hasWhatsapp, contact, onChanged }: {
  /** The route of this version's link. */
  url: string;
  link: ProposalLinkView | null;
  /** Only a ready version gets a new address. */
  ready: boolean;
  primary: boolean;
  companyName: string;
  hasWhatsapp: boolean;
  contact: ProposalContact;
  onChanged: () => Promise<void> | void;
}) {
  const notify = useToast();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [message, setMessage] = useState<string | null>(null);

  async function send(method: 'POST' | 'DELETE' | 'PATCH') {
    setBusy(true); setError('');
    try {
      const response = await fetch(url, { method });
      if (!response.ok) throw new Error(((await response.json().catch(() => ({}))) as { error?: string }).error ?? 'Não foi possível concluir. Tente de novo.');
      await onChanged();
      return true;
    } catch (failure) {
      setError(failure instanceof Error && !(failure instanceof TypeError) ? failure.message : 'Sem conexão. Tente de novo.');
      return false;
    } finally { setBusy(false); }
  }

  async function disable() {
    setMessage(null);
    if (!await send('DELETE')) return;
    notify({ message: 'Link desligado.', onUndo: () => void send('PATCH') });
  }

  const alert = error ? <p role="alert" className="text-body text-danger">{error}</p> : null;
  const address = link?.path ? `${window.location.origin}${link.path}` : null;

  if (!address) {
    if (!link && !ready) return null;
    const ended = link?.disabledAt ? `Link desligado ${whenLabel(link.disabledAt)}.`
      : link && new Date(link.expiresAt) <= new Date() ? `O link venceu ${whenLabel(link.expiresAt)}.`
        : link ? 'Este link não pode mais ser mostrado. Crie outro.' : null;
    return <div className="grid gap-2 border-t border-line pt-3">
      {ended ? <p className="text-caption text-ink-3">{ended}{link?.openCount ? ` ${openedLabel(link)}.` : ''}</p> : null}
      {alert}
      {ready ? <Button variant={primary ? 'primary' : 'secondary'} disabled={busy} onClick={() => void send('POST')}>
        {busy ? <Spinner label="Criando…" /> : <><LinkIcon size={18} aria-hidden="true" /> {link ? 'Criar novo link' : 'Criar link para o cliente'}</>}
      </Button> : null}
    </div>;
  }

  async function copy() {
    try {
      await navigator.clipboard.writeText(address!);
      notify({ message: 'Link copiado.' });
    } catch { setError('Não foi possível copiar. Selecione o endereço e copie.'); }
  }

  const written = message ?? `Olá! Segue a proposta de ${companyName}:\n${address}\nQualquer dúvida, é só me chamar.`;
  // The message is free to edit, but it never goes without the address.
  const text = written.includes(address) ? written : `${written}\n${address}`;
  const whatsappHref = `${contact.whatsapp?.split('?')[0] ?? 'https://wa.me/'}?text=${encodeURIComponent(text)}`;

  return <section aria-label="Link para o cliente" className="grid min-w-0 gap-2 border-t border-line pt-3">
    <div>
      <p className="text-body font-semibold text-ink">{openedLabel(link!)}</p>
      <p className="text-caption text-ink-3">Link válido até {day(new Date(new Date(link!.expiresAt).getTime() - 1).toISOString())}</p>
      <p className="select-all text-caption text-ink-3 [overflow-wrap:anywhere]">{address}</p>
    </div>
    {hasWhatsapp ? null : <p className="text-caption text-warning">O cliente não vê “Chamar no WhatsApp”: falta o número da empresa em Configurações &gt; Comercial (dono ou gestor).</p>}
    {alert}
    {message === null ? <div className="flex flex-wrap gap-2">
      <Button variant={primary ? 'primary' : 'secondary'} onClick={() => setMessage(written)}><WhatsappLogoIcon size={18} aria-hidden="true" /> Enviar pelo WhatsApp</Button>
      <Button onClick={() => void copy()}><CopyIcon size={18} aria-hidden="true" /> Copiar link</Button>
      <Button variant="quiet" disabled={busy} onClick={() => void disable()}>Desligar link</Button>
    </div> : <div className="grid gap-2">
      <TextArea label="Mensagem" rows={5} value={message} onChange={(event) => setMessage(event.target.value)} hint={contact.whatsapp ? 'Nada é enviado sozinho: o WhatsApp abre com o texto para você conferir.' : 'Sem WhatsApp na ficha: escolha o contato no WhatsApp. Nada é enviado sozinho.'} />
      <div className="flex flex-wrap gap-2">
        <a href={whatsappHref} target="_blank" rel="noreferrer" {...(contact.closed ? {} : contactProps(contact.name, { leadId: contact.leadId }))} className={buttonClass(primary ? 'primary' : 'secondary')}><WhatsappLogoIcon size={18} aria-hidden="true" /> Abrir no WhatsApp</a>
        <Button variant="quiet" onClick={() => setMessage(null)}>Cancelar</Button>
      </div>
    </div>}
  </section>;
}
