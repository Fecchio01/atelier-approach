import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, beforeAll, describe, expect, test, vi } from 'vitest';

vi.mock('next-auth', () => ({ CredentialsSignin: class extends Error {} }));
vi.mock('@/lib/auth', () => ({ signIn: vi.fn() }));
const device = vi.hoisted(() => ({ accounts: [] as object[], current: '' }));
vi.mock('@/lib/device-accounts', () => ({ deviceAccounts: async () => device.accounts, pageAccount: async () => device.current }));
vi.mock('@/lib/db', () => ({ prisma: { organization: { findUnique: vi.fn(async ({ where }: { where: { inviteToken: string } }) => where.inviteToken === 'vale' ? { name: 'Aurora Climatização' } : null) } } }));
vi.mock('next/headers', () => ({ headers: async () => new Headers() }));
const nav = vi.hoisted(() => ({ redirect: vi.fn((path: string) => { throw new Error(`redirect:${path}`); }) }));
vi.mock('next/navigation', () => nav);
vi.mock('next/server', () => ({ after: vi.fn() }));
vi.mock('@/lib/password-reset', () => ({ allowResetRequest: vi.fn(async () => true), sendResetLink: vi.fn(), isResetCodeValid: vi.fn(), resetPassword: vi.fn() }));
vi.mock('next/link', async () => {
  const { createElement } = await import('react');
  return { default: ({ href, children, prefetch: _prefetch, ...props }: React.PropsWithChildren<{ href: string; prefetch?: boolean }>) => createElement('a', { href, ...props }, children) };
});

import LoginPage from '../../app/login/page';
import ForgotPasswordPage from '../../app/esqueci-a-senha/page';
import ResetPasswordPage from '../../app/redefinir-senha/page';
import SignupPage from '../../app/cadastro/page';
import InvitePage from '../../app/convite/[token]/page';

beforeAll(() => { vi.stubGlobal('React', React); });

const login = async (params: Record<string, string> = {}) => renderToStaticMarkup(await LoginPage({ searchParams: Promise.resolve(params) }));
const invite = async (token: string) => renderToStaticMarkup(await InvitePage({ params: Promise.resolve({ token }), searchParams: Promise.resolve({}) }));

/** An entry screen: follows the theme, in the product colours, with no fixed colour. */
function expectEntryScreen(markup: string) {
  expect(markup).toContain('data-default-brand');
  expect(markup).not.toContain('data-theme-legacy');
  expect(markup).not.toMatch(/atelier-(green|surface|line|black)|text-white|bg-black|#[0-9a-f]{6}/i);
  expect(markup).not.toMatch(/text-(xs|\[1[0-2]px\])/);
}

const withEmail = () => {
  vi.stubEnv('RESEND_API_KEY', 'chave-de-teste');
  vi.stubEnv('EMAIL_FROM', 'nao-responda@atelier.test');
  vi.stubEnv('APP_URL', 'https://app.atelier.test');
};
const forgot = async (params: Record<string, string> = {}) => renderToStaticMarkup(await ForgotPasswordPage({ searchParams: Promise.resolve(params) }));
afterEach(() => { vi.unstubAllEnvs(); });

describe('password recovery screens', () => {
  test('hidden and refused without e-mail settings', async () => {
    for (const name of ['RESEND_API_KEY', 'EMAIL_FROM', 'APP_URL']) {
      withEmail();
      vi.stubEnv(name, '');
      expect(await login(), name).not.toContain('Esqueci');
      await expect(forgot(), name).rejects.toThrow('redirect:/login');
      expect(() => ResetPasswordPage(), name).toThrow('redirect:/login');
    }
  });

  test('the sign-in screen offers it, keeping the way of adding an account', async () => {
    withEmail();
    expect(await login()).toContain('href="/esqueci-a-senha"');
    device.accounts = [{ id: 'a', current: true, ok: true, name: 'Pessoa', company: 'Empresa', color: '#000000', onColor: '#ffffff', logo: null }];
    expect(await login({ adicionar: '1' })).toContain('href="/esqueci-a-senha?adicionar=1"');
    device.accounts = [];
    expect(await forgot({ adicionar: '1' })).toContain('href="/login?adicionar=1"');
  });

  test('asks for the e-mail, then answers without saying whether it exists', async () => {
    withEmail();
    const form = await forgot();
    expectEntryScreen(form);
    expect(form).toContain('name="email"');
    expect(await forgot({ enviado: '1' })).toContain('Se houver uma conta com esse e-mail');
  });

  test('the page of the link follows the same design', () => {
    withEmail();
    expectEntryScreen(renderToStaticMarkup(ResetPasswordPage()));
  });
});

describe('entry screens', () => {
  test('sign in: fields, the way to create a company and no recovery link yet', async () => {
    const markup = await login();
    expectEntryScreen(markup);
    for (const text of ['Seu próximo negócio começa aqui.', 'Encontre', 'Acompanhe', 'Evolua', 'E-mail', 'Senha', 'Entrar', 'Criar minha empresa']) expect(markup).toContain(text);
    expect(markup).toContain('href="/cadastro"');
    expect(markup).not.toContain('Esqueci');
    // Text is never pressed together.
    expect(markup).not.toContain('tracking-[-');
  });

  test('sign in answers the same as before for a wrong password, a block and a new password', async () => {
    expect(await login({ error: 'credentials' })).toContain('E-mail ou senha não conferem. Tente novamente.');
    expect(await login({ error: 'blocked' })).toContain('Muitas tentativas de entrada. Aguarde 15 minutos e tente de novo.');
    expect(await login({ password: 'updated' })).toContain('Senha atualizada. Entre com a nova senha.');
  });

  test('sign up: name, e-mail, password and the way back to sign in', async () => {
    const html = renderToStaticMarkup(await SignupPage({ searchParams: Promise.resolve({ error: 'email' }) }));
    expect(html).toContain('Esse e-mail já tem uma conta. Entre com ele ou use outro.');
    expectEntryScreen(html);
    for (const attribute of ['name="name"', 'name="email"', 'name="password"', 'minLength="8"', 'href="/login"']) expect(html).toContain(attribute);
  });

  test('a valid invitation names the company; a dead one offers the way out', async () => {
    const valid = await invite('vale');
    expectEntryScreen(valid);
    expect(valid).toContain('Entrar na Aurora Climatização');
    expect(valid).toContain('Entrar na equipe');
    const dead = await invite('morto');
    expectEntryScreen(dead);
    expect(dead).toContain('Link inválido');
    expect(dead).toContain('href="/login"');
    expect(dead).not.toContain('<form');
  });
});

describe('accounts of the device on the entry screens', () => {
  const aurora = { id: 'a', current: false, ok: true, name: 'Carla', company: 'Aurora', color: '#0b1f4d', onColor: '#ffffff', logo: null };
  const gone = { id: 'b', current: false, ok: false, email: 'fabio@horizonte.test' };

  test('signed out, lists what is remembered and offers not to remember', async () => {
    device.accounts = [aurora, gone];
    const markup = await login();
    for (const text of ['Contas neste aparelho', 'Aurora', 'Carla', 'fabio@horizonte.test', 'Entre de novo', 'Lembrar esta conta neste aparelho', 'Sair de todas']) expect(markup).toContain(text);
  });

  test('adding one while signed in asks for the password and can be cancelled', async () => {
    device.accounts = [{ ...aurora, current: true }];
    device.current = 'a';
    const markup = await login({ adicionar: '1' });
    expectEntryScreen(markup);
    expect(markup).toContain('Adicionar conta');
    expect(markup).toContain('Cancelar');
    expect(markup).not.toContain('Contas neste aparelho');
    device.accounts = [];
    device.current = '';
  });
});
