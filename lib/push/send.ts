import webpush from 'web-push';

import { vapidSettings } from './config';

/*
 * The one place a notice leaves the server. Everything else talks to `PushSender`, so tests replace
 * it and nothing is ever sent from them.
 */

export type PushDevice = { endpoint: string; p256dh: string; auth: string };
export type PushMessage = { title: string; body: string; url: string; tag: string };

/**
 * `gone`: the service no longer knows the device. `rejected`: it answered that it did not take the
 * message, so trying again cannot repeat it. `unknown`: no answer, it may have been taken.
 */
export type PushResult = 'sent' | 'gone' | 'rejected' | 'unknown';

export type PushSender = (device: PushDevice, message: PushMessage, options: { ttl: number }) => Promise<PushResult>;

const timeoutMs = 8_000;

export const sendPush: PushSender = async ({ endpoint, p256dh, auth }, message, { ttl }) => {
  const settings = vapidSettings();
  if (!settings) return 'rejected';
  const request = [{ endpoint, keys: { p256dh, auth } }, JSON.stringify(message), { vapidDetails: settings, TTL: ttl, timeout: timeoutMs, urgency: 'normal' as const }] as const;
  try {
    // Signs and encrypts without sending: a wrong key on the server must not count as a notice given.
    webpush.generateRequestDetails(...request);
  } catch (error) {
    console.error('[push] A notice could not be prepared', { reason: error instanceof Error ? error.name : 'unknown' });
    return 'rejected';
  }
  try {
    await webpush.sendNotification(...request);
    return 'sent';
  } catch (error) {
    const status = (error as { statusCode?: number }).statusCode;
    // Only the status is logged: the address of a device is a secret of its owner.
    console.error('[push] A notice was not delivered', { status: status ?? 'no answer' });
    if (status === 404 || status === 410) return 'gone';
    return status ? 'rejected' : 'unknown';
  }
};
