'use client';

import { useEffect } from 'react';

import { loadNotificationState, saveThisDevice, supportsPush } from '@/lib/push/client';

/**
 * On opening the system, refreshes the address of a device already turned on: browsers change it, and
 * a device not seen for a month stops receiving. Never asks for anything.
 */
export function NotificationSync({ publicKey }: { publicKey: string }) {
  useEffect(() => {
    if (!supportsPush() || Notification.permission !== 'granted') return;
    void loadNotificationState()
      .then(({ device }) => device ? saveThisDevice(publicKey) : undefined)
      // The next opening tries again; the settings screen shows how it stands.
      .catch(() => {});
  }, [publicKey]);
  return null;
}
