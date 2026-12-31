import { NextRequest } from 'next/server';
import { describe, expect, test, vi } from 'vitest';

// The auth wrapper of the middleware, reduced to what matters here: it says who the cookie belongs to
// and renews that cookie on every answer, as next-auth does.
const session = vi.hoisted(() => ({ id: 'member-b' as string | null, remember: true }));
vi.mock('next-auth', () => ({
  default: () => ({
    auth: (handler: (request: unknown) => Response | undefined) => async (request: NextRequest) => {
      const augmented = Object.assign(request, { auth: session.id ? { user: { id: session.id, remember: session.remember } } : null });
      const response = handler(augmented) ?? new Response();
      response.headers.append('set-cookie', 'authjs.session-token=renewed; Path=/; HttpOnly');
      response.headers.append('set-cookie', 'other=1; Path=/');
      return response;
    }
  })
}));

import middleware from '../../middleware';

const run = middleware as unknown as (request: NextRequest) => Promise<Response>;
const call = (path: string, method = 'GET', headers: Record<string, string> = {}) =>
  run(new NextRequest(`http://localhost${path}`, { method, headers }));
const browser = { 'sec-fetch-site': 'same-origin', origin: 'http://localhost' };
const renewed = (response: Response) => response.headers.getSetCookie().some((cookie) => cookie.startsWith('authjs.session-token'));

describe('a page of another account', () => {
  test('cannot send anything: the server refuses before any route runs', async () => {
    for (const [method, path] of [['POST', '/api/leads'], ['PATCH', '/api/leads/1'], ['DELETE', '/api/leads/1'], ['POST', '/crm']] as const) {
      const response = await call(path, method, { ...browser, 'x-arvello-account': 'member-a' });
      expect(response.status, `${method} ${path}`).toBe(409);
      expect(response.headers.get('x-arvello-account-changed')).toBe('1');
    }
    expect((await (await call('/api/leads', 'POST', { 'x-arvello-account': 'member-a' })).json()).error).toContain('Nada foi salvo');
  });

  test('cannot read either, so its screen is never filled with the other company', async () => {
    expect((await call('/crm', 'GET', { rsc: '1', 'x-arvello-account': 'member-a' })).status).toBe(409);
    expect((await call('/api/accounts', 'GET', { 'x-arvello-account': 'member-a' })).status).toBe(409);
  });

  test('is refused when a browser does not say which account the page belongs to', async () => {
    expect((await call('/api/leads', 'POST', browser)).status).toBe(409);
    expect((await call('/crm', 'POST', { origin: 'http://localhost' })).status).toBe(409);
  });

  test('lets the page of the current account through, and the ways of signing in', async () => {
    expect((await call('/api/leads', 'POST', { ...browser, 'x-arvello-account': 'member-b' })).status).toBe(200);
    expect((await call('/api/leads')).status).toBe(200);
    // Forms posted by the browser itself; both check the page on their own.
    expect((await call('/api/accounts', 'POST', browser)).status).toBe(200);
    expect((await call('/login', 'POST', browser)).status).toBe(200);
  });
});

describe('the session cookie', () => {
  test('is renewed only when a whole page is opened, so a late answer cannot bring the previous account back', async () => {
    expect(renewed(await call('/crm', 'GET', { 'sec-fetch-dest': 'document' }))).toBe(true);
    for (const headers of [{ 'sec-fetch-dest': 'empty', 'x-arvello-account': 'member-b' }, {}] as Record<string, string>[]) {
      const response = await call('/api/session', 'GET', headers);
      expect(renewed(response)).toBe(false);
      expect(response.headers.getSetCookie()).toContain('other=1; Path=/');
    }
    expect(renewed(await call('/api/leads', 'POST', { ...browser, 'x-arvello-account': 'member-a' }))).toBe(false);
  });

  test('is never made to last when the person asked not to be remembered', async () => {
    session.remember = false;
    expect(renewed(await call('/crm', 'GET', { 'sec-fetch-dest': 'document' }))).toBe(false);
    session.remember = true;
  });

  test('signing out elsewhere still lets the accounts of the device be reached', async () => {
    session.id = null;
    expect((await call('/api/accounts', 'POST', browser)).status).toBe(200);
    expect((await call('/api/leads')).headers.get('location')).toBe('http://localhost/login');
    session.id = 'member-b';
  });
});
