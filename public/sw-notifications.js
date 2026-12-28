// Imported by the generated service worker: tapping a notification returns to
// the running timer instead of opening a second copy of the app.
self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((windows) =>
      windows.length > 0 ? windows[0].focus() : self.clients.openWindow('/'),
    ),
  );
});
