import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
import { beforeEach, describe, expect, test, vi } from 'vitest';

const source = readFileSync('public/sw.js', 'utf8');
const origin = 'https://app.test';

type Window = { url: string; navigate: ReturnType<typeof vi.fn>; focus: ReturnType<typeof vi.fn> };
let listeners: Record<string, (event: any) => void>;
let windows: Window[];
const shown = vi.fn();
const openWindow = vi.fn();

const open = (path: string, navigable = true): Window => {
  const page: Window = { url: origin + path, focus: vi.fn(), navigate: vi.fn() };
  page.navigate.mockImplementation(async () => { if (!navigable) throw new Error('uncontrolled'); return page; });
  return page;
};
async function fire(name: string, event: Record<string, unknown>) {
  let work: Promise<unknown> = Promise.resolve();
  listeners[name]({ ...event, waitUntil: (promise: Promise<unknown>) => { work = promise; } });
  await work;
}
const click = (url: unknown) => fire('notificationclick', { notification: { close: vi.fn(), data: { url } } });

beforeEach(() => {
  listeners = {};
  windows = [];
  shown.mockReset();
  openWindow.mockReset();
  runInNewContext(source, {
    URL,
    self: {
      location: { origin }, skipWaiting: vi.fn(),
      addEventListener: (name: string, listener: (event: any) => void) => { listeners[name] = listener; },
      registration: { showNotification: shown },
      clients: { claim: vi.fn(), matchAll: async () => windows, openWindow }
    }
  });
});

describe('the service worker of the notices', () => {
  test('never stands between a page and the server, and keeps nothing', () => {
    expect(Object.keys(listeners).sort()).toEqual(['activate', 'install', 'notificationclick', 'push']);
    expect(source).not.toMatch(/caches|indexedDB|importScripts|fetch\(/);
  });

  test('shows what arrives, and something even when it cannot be read', async () => {
    await fire('push', { data: { json: () => ({ title: 'Retorno vencido', body: 'Empresa. Toque para ver.', url: '/avisos/abrir?conta=a', tag: 'a:followUp' }) } });
    expect(shown).toHaveBeenLastCalledWith('Retorno vencido', expect.objectContaining({ body: 'Empresa. Toque para ver.', tag: 'a:followUp', data: { url: '/avisos/abrir?conta=a' } }));
    await fire('push', { data: { json: () => { throw new Error('bad'); } } });
    await fire('push', { data: null });
    expect(shown).toHaveBeenCalledTimes(3);
    expect(shown).toHaveBeenLastCalledWith('Arvello Approach', expect.objectContaining({ data: { url: '/' } }));
  });

  test('a tap reuses the open window of the system, not the page of a customer', async () => {
    windows = [open('/p/abc'), open('/crm')];
    await click('/avisos/abrir?conta=a');
    expect(windows[0].navigate).not.toHaveBeenCalled();
    expect(windows[1].navigate).toHaveBeenCalledWith(`${origin}/avisos/abrir?conta=a`);
    expect(windows[1].focus).toHaveBeenCalled();
    expect(openWindow).not.toHaveBeenCalled();
  });

  test('a tap opens a window when there is none, or it cannot be moved', async () => {
    await click('/agentes');
    expect(openWindow).toHaveBeenLastCalledWith(`${origin}/agentes`);
    windows = [open('/crm', false)];
    await click('/agentes');
    expect(openWindow).toHaveBeenCalledTimes(2);
  });

  test('a tap never leaves this site', async () => {
    for (const url of ['https://evil.test/x', '//evil.test/x', undefined]) {
      await click(url);
      expect(openWindow).toHaveBeenLastCalledWith(`${origin}/`);
    }
  });
});
