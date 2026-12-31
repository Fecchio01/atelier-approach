import { createECDH, randomBytes } from 'node:crypto';
import { beforeEach, expect, test, vi } from 'vitest';

const library = vi.hoisted(() => ({ sendNotification: vi.fn(), generateRequestDetails: vi.fn() }));
vi.mock('web-push', () => ({ default: library }));

import { sendPush } from '../../lib/push/send';
import { subscriptionSchema } from '../../lib/push/subscription';

const device = { endpoint: 'https://fcm.googleapis.com/fcm/send/x', p256dh: 'p', auth: 'a' };
const message = { title: 'Retorno vencido', body: 'Empresa. Toque para ver.', url: '/avisos/abrir', tag: 'a:followUp' };
const send = () => sendPush(device, message, { ttl: 60 });

beforeEach(() => {
  vi.stubEnv('VAPID_PUBLIC_KEY', 'publica');
  vi.stubEnv('VAPID_PRIVATE_KEY', 'privada');
  vi.stubEnv('VAPID_SUBJECT', 'mailto:teste@atelier.test');
  vi.spyOn(console, 'error').mockImplementation(() => {});
  library.sendNotification.mockReset().mockResolvedValue({});
  library.generateRequestDetails.mockReset();
});

test('signs with the keys of the server and does not wait forever', async () => {
  await expect(send()).resolves.toBe('sent');
  expect(library.sendNotification).toHaveBeenCalledWith(
    { endpoint: device.endpoint, keys: { p256dh: 'p', auth: 'a' } }, JSON.stringify(message),
    { vapidDetails: { publicKey: 'publica', privateKey: 'privada', subject: 'mailto:teste@atelier.test' }, TTL: 60, timeout: 8000, urgency: 'normal' }
  );
});

test.each([[404, 'gone'], [410, 'gone'], [429, 'rejected'], [500, 'rejected'], [undefined, 'unknown']])('answer %s means %s', async (statusCode, result) => {
  library.sendNotification.mockRejectedValue(Object.assign(new Error('nope'), { statusCode }));
  await expect(send()).resolves.toBe(result);
});

test('the address of a device never reaches the log', async () => {
  library.sendNotification.mockRejectedValue(Object.assign(new Error(device.endpoint), { statusCode: 500, endpoint: device.endpoint }));
  await send();
  expect(JSON.stringify(vi.mocked(console.error).mock.calls)).not.toContain('fcm.googleapis.com');
});

test('a wrong key on the server sends nothing and can be tried again', async () => {
  library.generateRequestDetails.mockImplementation(() => { throw new Error('bad key'); });
  await expect(send()).resolves.toBe('rejected');
  expect(library.sendNotification).not.toHaveBeenCalled();
});

test('the library signs and encrypts for a device of the shape that is accepted, without sending', async () => {
  const { default: real } = await vi.importActual<typeof import('web-push')>('web-push') as unknown as { default: typeof import('web-push') };
  const browser = createECDH('prime256v1');
  const keys = { p256dh: browser.generateKeys('base64url'), auth: randomBytes(16).toString('base64url') };
  expect(subscriptionSchema.safeParse({ endpoint: device.endpoint, keys }).success).toBe(true);
  const details = real.generateRequestDetails({ endpoint: device.endpoint, keys }, JSON.stringify(message), {
    vapidDetails: { subject: 'mailto:teste@atelier.test', ...real.generateVAPIDKeys() }, TTL: 60
  });
  expect(details.headers.Authorization).toMatch(/^vapid t=/);
  expect(details.body!.toString('utf8')).not.toContain('Retorno');
});
