export const themes = ['auto', 'dark', 'light'] as const;
export type Theme = (typeof themes)[number];

export const themeCookie = 'arvello_theme';

export function parseTheme(value: string | undefined): Theme {
  return themes.find((theme) => theme === value) ?? 'dark';
}

// Kept in step with --ui-canvas: the browser needs the colour before any CSS loads.
const canvas = { dark: '#000000', light: '#f5f5f7' };

export function themeViewport(theme: Theme) {
  if (theme !== 'auto') return { themeColor: canvas[theme], colorScheme: theme };
  return {
    themeColor: [
      { media: '(prefers-color-scheme: light)', color: canvas.light },
      { media: '(prefers-color-scheme: dark)', color: canvas.dark }
    ],
    colorScheme: 'light dark' as const
  };
}

/**
 * Screens already built on the semantic colours. Every other screen stays black
 * whatever the person chose. Add a route here once it is converted; delete this
 * list and `followsTheme` when the last one is. See docs/design.md.
 */
const convertedScreens = ['/', '/painel', '/equipe', '/crm', '/configuracoes', '/metas', '/pesquisa', '/agentes', '/financeiro', '/relatorios'];

export function followsTheme(pathname: string) {
  return convertedScreens.some((screen) => pathname === screen || pathname.startsWith(`${screen}/`));
}
