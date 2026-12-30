/**
 * The keys that identify this server to the push services. Without the three, notices do not exist:
 * nothing is drawn, the routes answer 404 and nothing is sent.
 */
export function vapidSettings() {
  const publicKey = process.env.VAPID_PUBLIC_KEY?.trim();
  const privateKey = process.env.VAPID_PRIVATE_KEY?.trim();
  const subject = process.env.VAPID_SUBJECT?.trim();
  return publicKey && privateKey && subject ? { publicKey, privateKey, subject } : null;
}
