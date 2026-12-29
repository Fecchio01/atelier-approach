'use client';

import RootError from './error';
import { parseTheme, themeCookie } from '@/lib/theme';
import './globals.css';

/** Only for a failure in the root layout, which this replaces together with <html>. */
export default function GlobalError(props: { error: Error & { digest?: string }; reset: () => void }) {
  const cookie = typeof document === 'undefined' ? undefined : document.cookie.match(new RegExp(`(?:^|; )${themeCookie}=([^;]*)`))?.[1];
  return <html lang="pt-BR" data-theme={parseTheme(cookie)}>
    <head><title>Algo deu errado · Arvello Approach</title></head>
    <body><RootError {...props} /></body>
  </html>;
}
