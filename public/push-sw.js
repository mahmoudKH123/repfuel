// Added to the app's service worker (vite.config.ts importScripts). Rest-over alerts: the RepFuel server sends a push
// when a rest between sets ends (src/ui/restPush.ts); iPhone needs every push shown as a notification.
self.addEventListener('push', (event) => {
  let data = {}
  try { data = event.data ? event.data.json() : {} } catch { /* not JSON: use the default text */ }
  event.waitUntil(self.registration.showNotification(data.title || 'Rest over', {
    body: data.body || 'Time for your next set.',
    tag: 'rf-rest', // a new one replaces the last, so old alerts don't pile up
    icon: 'pwa-192.png',
  }))
})

// Tapping the notification opens RepFuel (or brings it to the front).
self.addEventListener('notificationclick', (event) => {
  event.notification.close()
  event.waitUntil(self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((list) => {
    const open = list.find((c) => 'focus' in c)
    return open ? open.focus() : self.clients.openWindow(self.registration.scope)
  }))
})
