import React from 'react';
import sharp from 'sharp';
import { renderToStaticMarkup } from 'react-dom/server';
import { afterEach, describe, expect, test, vi } from 'vitest';

vi.mock('next/navigation', () => ({ usePathname: () => '/', useRouter: () => ({ push: () => undefined, refresh: () => undefined }) }));
vi.mock('next/link', async () => {
  const { createElement } = await import('react');
  return {
    default: ({ href, children, scroll: _scroll, prefetch, ...props }: React.PropsWithChildren<{ href: string; scroll?: boolean; prefetch?: boolean }>) =>
      createElement('a', { href, ...props, 'data-prefetch': String(prefetch) }, children)
  };
});

import { AppShell } from '../../components/app-shell';

afterEach(() => vi.unstubAllGlobals());

// The sidebar: everyday areas first, then the ones used now and then.
const destinations = ['/', '/painel', '/crm', '/pesquisa', '/metas', '/agentes', '/financeiro', '/relatorios', '/equipe'];

describe('AppShell brand navigation', () => {
  test('serves the official wordmark with a transparent canvas', async () => {
    const image = 'public/brand/arvello_approach_com_nome_transparente.png';
    const metadata = await sharp(image).metadata();
    const { data, info } = await sharp(image).raw().toBuffer({ resolveWithObject: true });

    expect(metadata.hasAlpha).toBe(true);
    expect(info.channels).toBe(4);
    expect(data[3]).toBe(0);
    expect(data[(info.width - 1) * info.channels + 3]).toBe(0);
  });

  test('renders the Arvello logo lockup and a distinct icon for every primary destination', () => {
    vi.stubGlobal('React', React);
    const markup = renderToStaticMarkup(
      React.createElement(AppShell, {
        user: { name: 'Carlos Almeida', email: 'carlos@example.com' },
        onSignOut: async () => undefined,
        children: React.createElement('div', null, 'Conteúdo')
      })
    );

    expect(markup).toContain('alt="Arvello Approach"');
    expect(markup).toContain('src="/brand/arvello_approach_com_nome_transparente.png"');
    expect(markup).not.toContain('mix-blend-screen');
    // The logo sits on the page itself; only the chat dialog, outside <main>, dims what is behind it.
    expect(markup.match(/<main\b[\s\S]*<\/main>/)?.[0]).not.toMatch(/(?<![\w:-])bg-black(?![\w/-])/);
    expect(markup).toContain('data-atelier-design="apple"');
    expect(markup).toContain('data-testid="app-content-canvas"');
    expect(markup).toContain('atelier-app-canvas');
    expect(markup.match(/Sua operação comercial/g)).toHaveLength(3);
    expect(markup).toContain('xl:w-[150px]');
    expect(markup).toContain('w-full');
    expect(markup).not.toContain('Mais oficinas. Mais negócios.');
    const primaryNavigation = markup.match(/<nav aria-label="Navegação principal" class="[^"]*">([\s\S]*?)<\/nav>/);
    const links = primaryNavigation?.[1]?.match(/<a\b[\s\S]*?<\/a>/g) ?? [];
    expect(links.map((link) => link.match(/href="([^"]*)"/)?.[1])).toEqual(destinations);
    for (const link of links) expect(link).toMatch(/<(svg|img)\b/);
    expect(new Set(links.map((link) => link.match(/<(svg|img)\b[\s\S]*?(<\/svg>|\/>)/)?.[0])).size).toBe(destinations.length);
    expect(primaryNavigation?.[1]).toContain('Darwin');
  });

  test('renders a compact mobile header and keeps the desktop navigation separate', () => {
    vi.stubGlobal('React', React);
    const markup = renderToStaticMarkup(
      React.createElement(AppShell, {
        user: { name: 'Carlos Almeida', email: 'carlos@example.com' },
        onSignOut: async () => undefined,
        children: React.createElement('div', null, 'Conteúdo')
      })
    );
    const mobileHeader = markup.match(/<header\b[^>]*>[\s\S]*?<\/header>/)?.[0];
    const mobileDialog = markup.match(/<dialog\b[^>]*>[\s\S]*?<\/dialog>/)?.[0];
    const desktopSidebar = markup.match(/<aside\b[^>]*>[\s\S]*?<\/aside>/)?.[0];
    const desktopNavigation = desktopSidebar?.match(/<nav aria-label="Navegação principal"[^>]*>[\s\S]*?<\/nav>/)?.[0];

    // The photo opens the accounts, where Configurações also is.
    expect(mobileHeader).toContain('aria-label="Contas: Carlos Almeida"');
    expect(mobileHeader).toContain('aria-label="Abrir conversa com Darwin. Pronto para ajudar"');
    expect(markup).toContain('aria-label="Navegação principal mobile"');
    expect(markup).toContain('aria-label="Mais opções"');
    expect(mobileDialog).toContain('aria-label="Mais opções de navegação"');
    expect(mobileDialog).toContain('Sair da conta');
    expect(desktopSidebar).toContain('aria-label="Navegação principal"');
    expect(desktopSidebar).toContain('Sair da conta');
    expect(desktopSidebar?.match(/<a\b[^>]*aria-current=/g)).toHaveLength(1);
    expect(desktopNavigation?.match(/href="[^"]*"/g)).toEqual(destinations.map((href) => `href="${href}"`));
  });

  test('the phone bar offers search, and nothing floats over the page', () => {
    vi.stubGlobal('React', React);
    const markup = renderToStaticMarkup(
      React.createElement(AppShell, {
        user: { name: 'Carlos Almeida', email: 'carlos@example.com' },
        onSignOut: async () => undefined,
        children: React.createElement('div', null, 'Conteúdo')
      })
    );
    const bar = markup.match(/<nav aria-label="Navegação principal mobile"[^>]*>([\s\S]*?)<\/nav>/)?.[1];
    expect(bar).toContain('Buscar');
    expect(markup).not.toMatch(/<button[^>]*class="[^"]*fixed[^"]*"[^>]*aria-label="Abrir conversa com Darwin/);
    expect(markup).not.toMatch(/aria-label="Abrir conversa com Darwin[^"]*"[^>]*class="[^"]*\bfixed\b/);
  });

  test('does not prefetch every database-backed destination from desktop and mobile navigation', () => {
    vi.stubGlobal('React', React);
    const markup = renderToStaticMarkup(
      React.createElement(AppShell, {
        user: { name: 'Carlos Almeida', email: 'carlos@example.com' },
        onSignOut: async () => undefined,
        children: React.createElement('div', null, 'Conteúdo')
      })
    );
    const links = (label: string) => markup.match(new RegExp(`<nav aria-label="${label}"[^>]*>([\\s\\S]*?)</nav>`))?.[1].match(/<a\b[^>]*>/g) ?? [];
    // Sidebar, bottom bar (three, plus search and "Mais") and the drawer (the other six).
    for (const [label, count] of [['Navegação principal', 9], ['Navegação principal mobile', 3], ['Mais opções', 6]] as const) {
      expect(links(label)).toHaveLength(count);
      for (const link of links(label)) expect(link).toContain('data-prefetch="false"');
    }
  });
});
