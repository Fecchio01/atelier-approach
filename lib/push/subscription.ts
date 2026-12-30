import { z } from 'zod';

/*
 * The address of a device comes from the browser, and the server will call it. Only the push services
 * of the browsers are accepted, so it can never be turned against an address of our own network.
 */
const hosts = ['fcm.googleapis.com', 'android.googleapis.com'];
// Each of these names a family of hosts.
const domains = ['.push.services.mozilla.com', '.push.apple.com', '.notify.windows.com'];

export function isPushServiceUrl(value: string) {
  let url: URL;
  try { url = new URL(value); } catch { return false; }
  return url.protocol === 'https:' && !url.port && !url.username && !url.password
    && (hosts.includes(url.hostname) || domains.some((domain) => url.hostname.endsWith(domain)));
}

/** A key in base64url of exactly that many bytes. */
const key = (bytes: number) => z.string().max(120).regex(/^[A-Za-z0-9_-]+={0,2}$/)
  .refine((value) => Buffer.from(value, 'base64url').length === bytes);

export const subscriptionSchema = z.object({
  endpoint: z.string().max(2048).refine(isPushServiceUrl),
  keys: z.object({ p256dh: key(65), auth: key(16) })
});

export type PushSubscriptionInput = z.infer<typeof subscriptionSchema>;
