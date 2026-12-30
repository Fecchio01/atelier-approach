import { describe, expect, test, vi } from 'vitest';

import { accountGuardScript } from '../../lib/account-page';

/** A tab as the script sees it: one page of `page`, in a browser whose storage the tabs share. */
function tab(page: string, shared = new Map<string, string>()) {
  const listeners = new Map<string, ((event: Record<string, unknown>) => void)[]>();
  const attributes = new Map([['data-account', page]]);
  const note = new Map<string, string>();
  const sent: { url: string; headers: Headers }[] = [];
  let mutated = () => {};
  const on = (type: string, listener: (event: Record<string, unknown>) => void) => listeners.set(type, [...listeners.get(type) ?? [], listener]);
  const root = { style: { visibility: '' }, getAttribute: (name: string) => attributes.get(name) ?? null };
  const window = {
    URL, Headers,
    location: { href: 'http://app.test/crm', origin: 'http://app.test', pathname: '/crm', replace: vi.fn(), reload: vi.fn() },
    document: { documentElement: root, addEventListener: on },
    localStorage: { getItem: (key: string) => shared.get(key) ?? null, setItem: (key: string, value: string) => { shared.set(key, value); } },
    sessionStorage: { setItem: (key: string, value: string) => { note.set(key, value); } },
    addEventListener: on,
    fetch: vi.fn(async (input: string, init?: RequestInit) => {
      sent.push({ url: input, headers: new Headers(init?.headers) });
      return new Response(null, input.includes('refused') ? { status: 409, headers: { 'x-arvello-account-changed': '1' } } : { status: 204 });
    }),
    MutationObserver: class { constructor(callback: () => void) { mutated = callback; } observe() {} }
  };
  new Function('window', accountGuardScript)(window);
  const fire = (type: string, event: Record<string, unknown> = {}) => listeners.get(type)?.forEach((listener) => listener(event));
  return { window, root, sent, note, fire, change: (next: string) => { attributes.set('data-account', next); mutated(); } };
}
const settled = (promise: Promise<unknown>) => Promise.race([promise.then(() => true), new Promise((done) => setTimeout(() => done(false), 20))]);

describe('the guard of an open page', () => {
  test('says whose page it is on everything it sends to this site, and only there', async () => {
    const { window, sent } = tab('member-a');
    await window.fetch('/api/leads', { method: 'POST' });
    await window.fetch('https://elsewhere.test/x');
    expect(sent.map(({ headers }) => headers.get('x-arvello-account'))).toEqual(['member-a', null]);
  });

  test('says it belongs to nobody when it was drawn signed out, so signing in leaves it too', async () => {
    const { window, sent } = tab('');
    await window.fetch('/login', { method: 'POST' });
    expect(sent[0].headers.get('x-arvello-account')).toBe('none');
  });

  test('once another tab changes the account, sends nothing and leaves before a click lands', async () => {
    const shared = new Map<string, string>();
    const old = tab('member-a', shared);
    tab('member-b', shared);
    const click = { preventDefault: vi.fn(), stopImmediatePropagation: vi.fn() };
    old.fire('click', click);
    expect(click.preventDefault).toHaveBeenCalled();
    expect(await settled(old.window.fetch('/api/leads', { method: 'POST' }))).toBe(false);
    expect(old.sent).toEqual([]);
    expect(old.window.location.replace).toHaveBeenCalledExactlyOnceWith('/');
    expect(old.root.style.visibility).toBe('hidden');
    expect(old.note.size).toBe(1);
  });

  test('leaves when the server refuses it, without showing a failure', async () => {
    const page = tab('member-a');
    expect(await settled(page.window.fetch('/api/refused', { method: 'POST' }))).toBe(false);
    expect(page.window.location.replace).toHaveBeenCalledWith('/');
  });

  test('is not painted when brought back by the back button after a switch', () => {
    const shared = new Map<string, string>();
    const page = tab('member-a', shared);
    page.fire('pagehide', { persisted: true });
    expect(page.root.style.visibility).toBe('hidden');
    shared.set('arvello:account', 'member-b');
    page.fire('pageshow', { persisted: true });
    expect(page.root.style.visibility).toBe('hidden');
    expect(page.window.location.replace).toHaveBeenCalledWith('/');
  });

  test('comes back as it was when nothing changed', () => {
    const page = tab('member-a');
    page.fire('pagehide', { persisted: true });
    page.fire('pageshow', { persisted: true });
    expect(page.root.style.visibility).toBe('');
    expect(page.window.location.replace).not.toHaveBeenCalled();
  });

  test('reloads in full when the account changes under the same document', () => {
    const page = tab('member-a');
    page.change('member-b');
    expect(page.window.location.reload).toHaveBeenCalled();
    expect(page.note.size).toBe(0);
  });
});
