export function notificationsSupported(): boolean {
  return typeof window !== 'undefined' && 'Notification' in window;
}

export function notificationPermission(): NotificationPermission | 'unsupported' {
  if (!notificationsSupported()) return 'unsupported';
  return Notification.permission;
}

export async function requestNotificationPermission(): Promise<NotificationPermission> {
  if (!notificationsSupported()) return 'denied';
  return Notification.requestPermission();
}

const TAG = 'darktimer';

/**
 * Phones only show notifications through the service worker: `new Notification`
 * throws on Android and is ignored in iOS home screen apps. A failed
 * notification must never reach the timer, so every path swallows errors.
 */
export function showNotification(title: string, body?: string, { silent = true } = {}): void {
  if (!notificationsSupported()) return;
  if (Notification.permission !== 'granted') return;
  const options: NotificationOptions = {
    body,
    icon: '/pwa-192x192.png',
    tag: TAG, // replaces the previous notification instead of stacking
    silent, // in the app, audio is handled separately
  };

  if (typeof navigator !== 'undefined' && navigator.serviceWorker?.controller) {
    void navigator.serviceWorker.ready
      .then((registration) => registration.showNotification(title, options))
      .catch((error) => console.error('Failed to show notification:', error));
    return;
  }

  try {
    new Notification(title, options);
  } catch (error) {
    console.error('Failed to show notification:', error);
  }
}

export function clearNotifications(): void {
  if (typeof navigator === 'undefined' || !navigator.serviceWorker?.controller) return;
  void navigator.serviceWorker.ready
    .then((registration) => registration.getNotifications?.({ tag: TAG }))
    .then((shown) => shown?.forEach((notification) => notification.close()))
    .catch(() => undefined);
}

/** Marks the home screen icon. iOS and desktop only; Android badges by itself. */
export function setIconBadge(on: boolean): void {
  if (typeof navigator === 'undefined') return;
  const change = on ? navigator.setAppBadge?.(1) : navigator.clearAppBadge?.();
  void change?.catch(() => undefined);
}
