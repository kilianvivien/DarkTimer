import { describe, expect, it, vi } from 'vitest';
import {
  notificationPermission,
  notificationsSupported,
  requestNotificationPermission,
  showNotification,
} from './notifications';

type NotificationMockClass = {
  permission: NotificationPermission;
  requestPermission: ReturnType<typeof vi.fn>;
  instances: Array<{ title: string; options?: NotificationOptions }>;
};

describe('notifications helpers', () => {
  it('reflects support and permission state', async () => {
    const notificationMock = window.Notification as unknown as NotificationMockClass;
    notificationMock.permission = 'default';
    notificationMock.requestPermission.mockResolvedValueOnce('granted');

    expect(notificationsSupported()).toBe(true);
    expect(notificationPermission()).toBe('default');
    await expect(requestNotificationPermission()).resolves.toBe('granted');
  });

  it('only creates notifications when permission is granted', () => {
    const notificationMock = window.Notification as unknown as NotificationMockClass;
    notificationMock.permission = 'default';
    showNotification('Nope');
    expect(notificationMock.instances).toHaveLength(0);

    notificationMock.permission = 'granted';
    showNotification('Ready', 'Phase complete');

    expect(notificationMock.instances).toEqual([
      {
        title: 'Ready',
        options: {
          body: 'Phase complete',
          icon: '/pwa-192x192.png',
          silent: true,
          tag: 'darktimer',
        },
      },
    ]);
  });

  it('never throws where the constructor is illegal, as on Android', () => {
    const original = window.Notification;
    const logged = vi.spyOn(console, 'error').mockImplementation(() => undefined);
    const illegal = Object.assign(function () { throw new TypeError('Illegal constructor'); }, { permission: 'granted' });
    Object.defineProperty(window, 'Notification', { configurable: true, writable: true, value: illegal });

    expect(() => showNotification('Agitate now')).not.toThrow();

    Object.defineProperty(window, 'Notification', { configurable: true, writable: true, value: original });
    logged.mockRestore();
  });

  it('goes through the service worker when there is one', async () => {
    const notificationMock = window.Notification as unknown as NotificationMockClass;
    notificationMock.permission = 'granted';
    notificationMock.instances.length = 0;
    const show = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: { controller: {}, ready: Promise.resolve({ showNotification: show }) },
    });

    showNotification('Agitate now', 'Every minute');
    await vi.waitFor(() => expect(show).toHaveBeenCalledWith('Agitate now', expect.objectContaining({ body: 'Every minute' })));
    expect(notificationMock.instances).toHaveLength(0);
    Reflect.deleteProperty(navigator, 'serviceWorker');
  });
});
