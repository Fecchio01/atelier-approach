/*
 * Outgoing e-mail, through the Resend HTTP API. Without all three settings there is no e-mail, and
 * whatever depends on it stays hidden.
 */

const localHosts = ['127.0.0.1', 'localhost', '[::1]'];

/** The public address of the system, from the settings only: a request cannot choose it. */
function publicAddress(configured: string | undefined) {
  if (!configured) return null;
  try {
    const url = new URL(configured);
    const safe = url.protocol === 'https:' || (url.protocol === 'http:' && localHosts.includes(url.hostname));
    return safe ? url.origin : null;
  } catch {
    return null;
  }
}

export function emailSettings() {
  const apiKey = process.env.RESEND_API_KEY?.trim();
  const from = process.env.EMAIL_FROM?.trim();
  const appUrl = publicAddress(process.env.APP_URL?.trim());
  return apiKey && from && appUrl ? { apiKey, from, appUrl } : null;
}

export type Email = { to: string; subject: string; text: string; html: string };

/** Throws when it was not accepted. The error carries no address and no content. */
export async function sendEmail({ to, ...message }: Email) {
  const settings = emailSettings();
  if (!settings) throw new Error('email-not-configured');
  const response = await fetch('https://api.resend.com/emails', {
    method: 'POST',
    headers: { Authorization: `Bearer ${settings.apiKey}`, 'Content-Type': 'application/json', 'User-Agent': 'arvello-approach' },
    body: JSON.stringify({ from: settings.from, to: [to], ...message }),
    cache: 'no-store',
    signal: AbortSignal.timeout(10_000)
  });
  if (!response.ok) throw new Error(`email-refused-${response.status}`);
}
