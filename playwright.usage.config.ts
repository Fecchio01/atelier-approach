import path from 'node:path';
import { loadEnvConfig } from '@next/env';
import { defineConfig } from '@playwright/test';
import webpush from 'web-push';

import { baseURL, emailOutbox, outputDir, port, usageDatabaseUrl, usageRoot } from './tests/usage/support/env';

loadEnvConfig(process.cwd());

const guard = path.join(usageRoot, 'support', 'network-guard.cjs');
const outbox = path.join(usageRoot, 'support', 'email-outbox.cjs');
// Every integration stays off, even when a local .env file holds real keys.
const blank = Object.fromEntries([
  'APIFY_API_TOKEN', 'APIFY_PROSPECTING_ENABLED', 'FSQ_PLACES_TOKEN', 'GOOGLE_GENERATIVE_AI_API_KEY',
  'MESSAGING_PROVIDER_NAME', 'MESSAGING_WEBHOOK_SECRET', 'CRON_SECRET', 'VERCEL', 'VERCEL_OIDC_TOKEN',
  'AUTH_INTERNAL_EMAIL', 'AUTH_INTERNAL_PASSWORD', 'AUTH_INTERNAL_SECONDARY_EMAIL', 'AUTH_INTERNAL_SECONDARY_PASSWORD'
].map((name) => [name, '']));

// Keys made for this run only: the notices are on, and the network guard keeps anything from leaving.
// USAGE_NO_PUSH=1 runs the system as it is without them.
const vapid = process.env.USAGE_NO_PUSH ? { publicKey: '', privateKey: '' } : webpush.generateVAPIDKeys();

// USAGE_BUILD names a finished `next build` folder: lighter than the dev server, and it is what goes live.
const built = process.env.USAGE_BUILD;

export default defineConfig({
  testDir: './tests/usage',
  testMatch: '**/*.uso.ts',
  globalSetup: './tests/usage/support/setup.ts',
  globalTeardown: './tests/usage/support/report.ts',
  outputDir: path.join(outputDir, 'failures'),
  workers: 1,
  // The dev server compiles each screen on the first visit, and the machine may be busy.
  timeout: 240_000,
  expect: { timeout: 60_000 },
  reporter: 'list',
  use: {
    baseURL,
    browserName: 'chromium',
    locale: 'pt-BR',
    timezoneId: 'America/Sao_Paulo',
    contextOptions: { reducedMotion: 'reduce' },
    launchOptions: {
      executablePath: process.env.CHROMIUM_PATH || undefined,
      // 3D drawn in software overloads the machine, and captures do not need it.
      args: ['--disable-webgl', '--disable-3d-apis']
    }
  },
  projects: [
    { name: 'pc', use: { viewport: { width: 1440, height: 900 } } },
    { name: 'cel', use: { viewport: { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true } }
  ],
  webServer: {
    command: `node scripts/copy-pdfjs-assets.mjs && ./node_modules/.bin/next ${built ? 'start' : 'dev'} --hostname 127.0.0.1 --port ${port}`,
    url: `${baseURL}/login`,
    timeout: 180_000,
    reuseExistingServer: false,
    env: {
      ...(process.env as Record<string, string>),
      ...blank,
      DATABASE_URL: usageDatabaseUrl(),
      AUTH_SECRET: 'local-usage-tests-only',
      // A made-up map key (the images are simulated in the browser). USAGE_MAP_KEY='' runs without the map.
      GEOAPIFY_API_KEY: process.env.USAGE_MAP_KEY ?? 'chave-ficticia-de-teste',
      // Already ignored by git and listed in tsconfig.json.
      NEXT_DIST_DIR: built || '.next-e2e',
      AUTH_TRUST_HOST: 'true',
      NEXT_TELEMETRY_DISABLED: '1',
      // E-mail is on, with a made up key: the preload keeps every message in a file instead of sending it.
      RESEND_API_KEY: 'usage-tests-only',
      EMAIL_FROM: 'Arvello Approach <nao-responda@arvello.test>',
      APP_URL: baseURL,
      USAGE_EMAIL_OUTBOX: emailOutbox,
      VAPID_PUBLIC_KEY: vapid.publicKey,
      VAPID_PRIVATE_KEY: vapid.privateKey,
      VAPID_SUBJECT: vapid.publicKey && 'mailto:testes@arvello.test',
      NODE_OPTIONS: `${process.env.NODE_OPTIONS ?? ''} --require ${JSON.stringify(guard)} --require ${JSON.stringify(outbox)}`.trim()
    }
  }
});
