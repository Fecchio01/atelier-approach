/* What the browser does to receive notices. Only in the browser. */

const script = '/sw.js';

/** An iPhone or iPad receives notices only from the Home Screen (iOS 16.4 or later). */
export function needsHomeScreen() {
  const apple = /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  const installed = (navigator as { standalone?: boolean }).standalone === true || window.matchMedia('(display-mode: standalone)').matches;
  return apple && !installed;
}

export const isAppleTouch = () => /iPad|iPhone|iPod/.test(navigator.userAgent) || (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);

export const supportsPush = () => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

/** Registering is harmless: nothing is asked and nothing arrives until the person turns a device on. */
export const registerWorker = () => navigator.serviceWorker.register(script, { updateViaCache: 'none' });

const bytes = (base64url: string) => Uint8Array.from(atob(base64url.replace(/-/g, '+').replace(/_/g, '/')), (character) => character.charCodeAt(0));

async function subscription(publicKey: string) {
  await registerWorker();
  const { pushManager } = await navigator.serviceWorker.ready;
  const wanted = bytes(publicKey);
  const current = await pushManager.getSubscription();
  if (current) {
    const used = current.options.applicationServerKey;
    // The keys of the server changed: the old address no longer accepts its messages.
    if (!used || new Uint8Array(used).join() === wanted.join()) return current;
    await current.unsubscribe();
  }
  return pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: wanted });
}

/** Sends this browser's address to the server, for the account of the page. */
export async function saveThisDevice(publicKey: string) {
  const current = await subscription(publicKey);
  const response = await fetch('/api/notifications', {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ subscription: current.toJSON() })
  });
  if (!response.ok) throw new Error((await response.json().catch(() => ({})) as { error?: string }).error ?? 'Não foi possível ligar os avisos neste aparelho.');
}

export async function loadNotificationState() {
  const response = await fetch('/api/notifications', { cache: 'no-store' });
  if (!response.ok) throw new Error(String(response.status));
  return await response.json() as { preferences: { followUp: boolean; morning: boolean; darwin: boolean }; device: boolean };
}
