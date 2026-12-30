'use client';

import { useEffect, useId, useState } from 'react';

import { isAppleTouch, loadNotificationState, needsHomeScreen, registerWorker, saveThisDevice, supportsPush } from '@/lib/push/client';
import type { NoticeKind, NoticePreferences } from '@/lib/push/preferences';
import { Button, Group, Row, Skeleton, Spinner } from './ui';
import { Switch } from './ui/switch';

const kinds: { kind: NoticeKind; label: string; detail: string }[] = [
  { kind: 'followUp', label: 'Retorno vencido', detail: 'Quando chega a hora de um retorno seu.' },
  { kind: 'morning', label: 'Resumo da manhã', detail: 'Entre 8h e 12h, só se houver algo em Hoje.' },
  { kind: 'darwin', label: 'Lista do Darwin pronta', detail: 'Quando a pesquisa do dia termina.' }
];

/** How this device stands. */
type Device = 'loading' | 'unsupported' | 'install' | 'blocked' | 'off' | 'on';

const failed = 'Não foi possível salvar. Tente de novo.';

async function currentDevice(registered: boolean): Promise<Device> {
  if (needsHomeScreen()) return 'install';
  if (!supportsPush()) return 'unsupported';
  if (Notification.permission === 'denied') return 'blocked';
  if (!registered || Notification.permission !== 'granted') return 'off';
  const worker = await registerWorker();
  return await worker.pushManager.getSubscription() ? 'on' : 'off';
}

export function NotificationSettings({ publicKey }: { publicKey: string }) {
  const [preferences, setPreferences] = useState<NoticePreferences | null>(null);
  const [device, setDevice] = useState<Device>('loading');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const id = useId();

  useEffect(() => {
    let here = true;
    loadNotificationState().then(async (state) => {
      const found = await currentDevice(state.device).catch((): Device => 'unsupported');
      if (!here) return;
      setPreferences(state.preferences);
      setDevice(found);
      // Ready before the touch: Safari only accepts a subscription asked right after it.
      if (found === 'off') void registerWorker().catch(() => {});
    }, () => { if (here) setError('Não foi possível carregar os avisos. Recarregue a página.'); });
    return () => { here = false; };
  }, []);

  async function turnOn() {
    setError('');
    // The first thing after the touch: browsers ignore a request that comes later.
    const permission = await Notification.requestPermission();
    if (permission !== 'granted') {
      setDevice(permission === 'denied' ? 'blocked' : 'off');
      return;
    }
    setBusy(true);
    try {
      await saveThisDevice(publicKey);
      setDevice('on');
    } catch (problem) {
      // Messages of the browser are in English and say little to the person.
      setError(problem instanceof Error && problem.name === 'Error' ? problem.message : 'O navegador não conseguiu ligar os avisos. Tente de novo.');
    } finally {
      setBusy(false);
    }
  }

  async function turnOff() {
    setError('');
    setBusy(true);
    const response = await fetch('/api/notifications', { method: 'DELETE' }).catch(() => null);
    if (response?.ok) setDevice('off');
    else setError(failed);
    setBusy(false);
  }

  async function choose(kind: NoticeKind, value: boolean) {
    const before = preferences!;
    setError('');
    setPreferences({ ...before, [kind]: value });
    // Asking for a notice on a device that is off would bring nothing: this same touch turns it on.
    const enable = value && device === 'off' ? turnOn() : null;
    const response = await fetch('/api/notifications', {
      method: 'PUT', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ [kind]: value })
    }).catch(() => null);
    if (!response?.ok) {
      setPreferences((now) => ({ ...now!, [kind]: before[kind] }));
      setError(failed);
    }
    await enable;
  }

  const note = device === 'on' ? 'Ligado neste aparelho.'
    : device === 'off' ? 'Desligado neste aparelho.'
      : device === 'blocked' ? 'Bloqueado neste aparelho.'
        : device === 'install' ? 'Falta colocar o sistema na tela de início.'
          : device === 'unsupported' ? 'Este navegador não recebe avisos.' : '';

  return <div className="space-y-3">
    <Group title="Avisos no celular" footer="Valem para você, em até 5 aparelhos. Nada chega das 21h às 7h. A tela bloqueada mostra só quantidades e o nome da sua empresa.">
      {!preferences ? <Row>{error ? <span role="alert" className="text-body text-danger">{error}</span> : <span role="status" aria-label="Carregando avisos" className="w-full"><Skeleton className="h-9 w-full" /></span>}</Row> : <>
        <Row className="flex-wrap justify-between">
          <span className="min-w-0 flex-1">
            <span className="block text-body text-ink">Neste aparelho</span>
            <span role="status" className={`block text-caption ${device === 'blocked' ? 'text-warning' : 'text-ink-3'}`}>{note}</span>
          </span>
          {busy ? <Spinner label="Aguarde…" />
            : device === 'off' ? <Button variant="secondary" onClick={() => void turnOn()}>Ligar neste aparelho</Button>
              : device === 'on' ? <Button variant="quiet" onClick={() => void turnOff()}>Desligar</Button> : null}
        </Row>
        {device === 'blocked' ? <Row>
          <p className="text-body text-ink-2">{isAppleTouch()
            ? 'Abra os Ajustes do aparelho, toque em Notificações, escolha Arvello Approach e ative Permitir Notificações. Depois volte aqui.'
            : 'No navegador, abra o ícone ao lado do endereço (cadeado ou ajustes), entre em Notificações, escolha Permitir e recarregue a página.'}</p>
        </Row> : null}
        {device === 'install' ? <Row>
          <ol className="list-decimal space-y-1 pl-5 text-body text-ink-2">
            <li>No Safari, toque em Compartilhar (o quadrado com a seta).</li>
            <li>Escolha Adicionar à Tela de Início.</li>
            <li>Abra o Arvello pelo novo ícone, entre e volte a esta tela.</li>
          </ol>
        </Row> : null}
        {kinds.map(({ kind, label, detail }) => <Row key={kind} className="justify-between">
          <span className="min-w-0 flex-1">
            <span className="block text-body text-ink">{label}</span>
            <span id={`${id}-${kind}`} className="block text-caption text-ink-3">{detail}</span>
          </span>
          <Switch label={label} describedBy={`${id}-${kind}`} checked={preferences[kind]} disabled={busy} onChange={(value) => void choose(kind, value)} />
        </Row>)}
      </>}
    </Group>
    {error && preferences ? <p role="alert" className="rounded-card bg-danger/10 px-4 py-3 text-body text-danger">{error}</p> : null}
  </div>;
}
