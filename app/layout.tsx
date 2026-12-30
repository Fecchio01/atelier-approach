import type { Metadata, Viewport } from 'next';
import { cookies, headers } from 'next/headers';
import { accountAttribute, accountGuardScript, publicPageHeader } from '@/lib/account-page';
import { pageAccount } from '@/lib/device-accounts';
import { getRequestBrand } from '@/lib/request-brand';
import { parseTheme, themeCookie, themeViewport } from '@/lib/theme';
import './globals.css';

const chosenTheme = async () => parseTheme((await cookies()).get(themeCookie)?.value);

export async function generateMetadata(): Promise<Metadata> {
  return {
    title: 'Arvello Approach',
    applicationName: 'Arvello Approach',
    description: 'Plataforma comercial Arvello Approach',
    icons: {
      icon: [
        { url: '/brand/arvello_approach_sem_nome_fundo_preto.png?v=7', type: 'image/png' }
      ],
      apple: [{ url: '/icons/arvello-approach-apple.png?v=8', sizes: '180x180', type: 'image/png' }]
    },
    manifest: null,
    appleWebApp: {
      capable: true,
      title: 'Arvello Approach',
      // The translucent status bar writes in white, which only reads on black.
      statusBarStyle: await chosenTheme() === 'dark' ? 'black-translucent' : 'default'
    }
  };
}

export async function generateViewport(): Promise<Viewport> {
  return themeViewport(await chosenTheme());
}

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  // Written by the server so the first paint is already in the chosen colours.
  const theme = await chosenTheme();
  const brand = await getRequestBrand();
  const account = (await headers()).has(publicPageHeader) ? '' : await pageAccount();
  return (
    <html lang="pt-BR" data-theme={theme} style={brand?.cssVariables} {...{ [accountAttribute]: account }}>
      <head>
        {/* First of all, so nothing the page sends goes without saying whose page it is. */}
        <script dangerouslySetInnerHTML={{ __html: accountGuardScript }} />
        <link rel="manifest" href="/manifest-v7.webmanifest" />
        <link rel="apple-touch-startup-image" href="/launch/ios-390x844.png?v=7" media="(device-width: 390px) and (device-height: 844px) and (-webkit-device-pixel-ratio: 3) and (orientation: portrait)" />
        <link rel="apple-touch-startup-image" href="/launch/ios-393x852.png?v=7" media="(device-width: 393px) and (device-height: 852px) and (-webkit-device-pixel-ratio: 3) and (orientation: portrait)" />
        <link rel="apple-touch-startup-image" href="/launch/ios-402x874.png?v=7" media="(device-width: 402px) and (device-height: 874px) and (-webkit-device-pixel-ratio: 3) and (orientation: portrait)" />
        <link rel="apple-touch-startup-image" href="/launch/ios-414x896.png?v=7" media="(device-width: 414px) and (device-height: 896px) and (-webkit-device-pixel-ratio: 3) and (orientation: portrait)" />
        <link rel="apple-touch-startup-image" href="/launch/ios-428x926.png?v=7" media="(device-width: 428px) and (device-height: 926px) and (-webkit-device-pixel-ratio: 3) and (orientation: portrait)" />
        <link rel="apple-touch-startup-image" href="/launch/ios-430x932.png?v=7" media="(device-width: 430px) and (device-height: 932px) and (-webkit-device-pixel-ratio: 3) and (orientation: portrait)" />
        <link rel="apple-touch-startup-image" href="/launch/ios-440x956.png?v=7" media="(device-width: 440px) and (device-height: 956px) and (-webkit-device-pixel-ratio: 3) and (orientation: portrait)" />
        <link rel="apple-touch-startup-image" href="/launch/ios-375x812.png?v=7" media="(device-width: 375px) and (device-height: 812px) and (-webkit-device-pixel-ratio: 3) and (orientation: portrait)" />
        <link rel="apple-touch-startup-image" href="/launch/ios-375x667.png?v=7" media="(device-width: 375px) and (device-height: 667px) and (-webkit-device-pixel-ratio: 2) and (orientation: portrait)" />
      </head>
      <body>
        {children}
      </body>
    </html>
  );
}
