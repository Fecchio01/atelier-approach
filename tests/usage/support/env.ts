import path from 'node:path';

export const usageRoot = path.resolve(__dirname, '..');
export const outputDir = path.resolve(process.env.USAGE_OUT ?? 'usage-report');
export const dataDir = path.join(outputDir, '.data');
/** Where the simulated e-mail service leaves what it was asked to send. */
export const emailOutbox = path.join(dataDir, 'emails.jsonl');
export const port = Number(process.env.USAGE_PORT ?? '3300');
export const baseURL = `http://127.0.0.1:${port}`;

const localHosts = ['127.0.0.1', 'localhost', '[::1]'];

/** A database of its own on this machine: the usage run erases it every time. */
export function usageDatabaseUrl(env: Record<string, string | undefined> = process.env) {
  const configured = env.USAGE_DATABASE_URL ?? env.TEST_DATABASE_URL;
  if (!configured) throw new Error('Defina TEST_DATABASE_URL (ou USAGE_DATABASE_URL) apontando para um PostgreSQL local.');
  const url = new URL(configured);
  // Query parameters such as `host` override the address in the URL.
  if (!localHosts.includes(url.hostname) || url.searchParams.has('host')) {
    throw new Error('Os testes de uso só rodam contra um PostgreSQL desta máquina.');
  }
  const database = url.pathname.slice(1).replace(/_uso$/, '');
  url.pathname = `/${database}_uso`;
  url.search = '?schema=atelier';
  return url.toString();
}
