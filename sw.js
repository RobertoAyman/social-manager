const CACHE_NAME = 'smm-pwa-v14-0-0';
const ASSETS = [
  './',
  './index.html',
  './config.js',
  './manifest.json',
  './icon-192.png',
  './icon-512.png',
  './css/app.css?v=14.0',
  './js/core.js?v=14.0',
  './js/v13-ux.js?v=14.0',
  './js/ui.js?v=14.0',
  './js/meta.js?v=14.0',
  './js/focus.js?v=14.0',
  './js/ai.js?v=14.0',
  './js/v13-phase2.js?v=14.0',
  './js/v13-phase3.js?v=14.0',
  './js/v13-phase4.js?v=14.0',
  './js/v14-apple.js?v=14.0'
];

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      Promise.allSettled(
        ASSETS.map((url) =>
          fetch(url, { cache: 'no-cache' })
            .then((res) => (res && res.ok ? cache.put(url, res.clone()) : null))
            .catch(() => null)
        )
      )
    ).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  if (url.origin !== self.location.origin) {
    event.respondWith(fetch(event.request).catch(() => caches.match(event.request)));
    return;
  }
  event.respondWith(
    fetch(event.request)
      .then((res) => {
        if (res && res.ok) {
          const clone = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone)).catch(() => {});
        }
        return res;
      })
      .catch(() => caches.match(event.request))
  );
});

// ====== V9.3: Web Push Notifications ======
self.addEventListener('push', (event) => {
  let payload = {
    title: '⚡ مدير السوشيال',
    body: 'عندك تحديث جديد في حساباتك.',
    tag: 'smm-general',
    target: 'morning',
    url: './?open=morning'
  };
  try {
    if (event.data) {
      const parsed = event.data.json();
      if (parsed && typeof parsed === 'object') {
        payload = Object.assign(payload, parsed);
      }
    }
  } catch (e) {
    try {
      const txt = event.data ? event.data.text() : '';
      if (txt) payload.body = txt;
    } catch (_) {}
  }

  const options = {
    body: payload.body || '',
    icon: './icon-192.png',
    badge: './icon-192.png',
    dir: 'rtl',
    lang: 'ar',
    tag: payload.tag || 'smm-general',
    renotify: true,
    requireInteraction: Boolean(payload.requireInteraction),
    data: {
      url: payload.url || './?open=morning',
      target: payload.target || 'morning'
    }
  };

  event.waitUntil(self.registration.showNotification(payload.title || '⚡ مدير السوشيال', options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const data = (event.notification && event.notification.data) || {};
  const target = data.target || 'morning';
  const relUrl = data.url || ('./?open=' + encodeURIComponent(target));
  const fullUrl = new URL(relUrl, self.registration.scope).href;

  event.waitUntil(
    self.clients.matchAll({ type: 'window', includeUncontrolled: true }).then((clientList) => {
      for (const client of clientList) {
        try {
          if (client.url.startsWith(self.registration.scope)) {
            client.postMessage({ type: 'OPEN_NOTIFICATION_TARGET', target });
            return client.focus();
          }
        } catch (e) {}
      }
      if (self.clients.openWindow) {
        return self.clients.openWindow(fullUrl);
      }
      return null;
    })
  );
});
