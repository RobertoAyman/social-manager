const CACHE_PREFIX = 'smm-pwa-';
const CACHE_NAME = 'smm-pwa-v14-3-1';
const ASSETS = [
  './',
  './index.html',
  './config.js',
  './manifest.json',
  './icon-192.png',
  './icon-512.png',
  './icon-maskable-192.png',
  './icon-maskable-512.png',
  './css/app.css?v=14.3.1',
  './css/design-system.css?v=14.3.1',
  './js/design-system.js?v=14.3.1',
  './js/core.js?v=14.3.1',
  './js/v13-ux.js?v=14.3.1',
  './js/ui.js?v=14.3.1',
  './js/meta.js?v=14.3.1',
  './js/focus.js?v=14.3.1',
  './js/ai.js?v=14.3.1',
  './js/v13-phase2.js?v=14.3.1',
  './js/v13-phase3.js?v=14.3.1',
  './js/v13-phase4.js?v=14.3.1',
  './js/v14-apple.js?v=14.3.1'
];

function fetchWithTimeout(request, ms) {
  const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const t = ctrl ? setTimeout(() => ctrl.abort(), ms || 4000) : null;
  return fetch(request, ctrl ? { signal: ctrl.signal } : undefined)
    .finally(() => { if (t) clearTimeout(t); });
}

self.addEventListener('install', (event) => {
  event.waitUntil(
    caches.open(CACHE_NAME).then((cache) =>
      Promise.all(
        ASSETS.map((url) =>
          fetch(url, { cache: 'no-cache' })
            .then((res) => {
              if (!res || !res.ok) throw new Error('Precache failed: ' + url);
              return cache.put(url, res.clone());
            })
        )
      )
    ).then(() => self.skipWaiting())
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches.keys().then((keys) =>
      Promise.all(keys.filter((k) => k.startsWith(CACHE_PREFIX) && k !== CACHE_NAME).map((k) => caches.delete(k)))
    ).then(() => self.clients.claim())
  );
});

self.addEventListener('fetch', (event) => {
  if (event.request.method !== 'GET') return;
  const url = new URL(event.request.url);
  const hasShareParam = url.searchParams.has('share');

  if (url.origin !== self.location.origin) {
    const isStaticCdn = (url.hostname === 'fonts.googleapis.com' && url.pathname.startsWith('/css2'))
      || url.hostname === 'fonts.gstatic.com'
      || (url.hostname === 'cdn.jsdelivr.net' && url.pathname.startsWith('/npm/@supabase/supabase-js@2'));
    if (!isStaticCdn) return;
    event.respondWith(
      fetchWithTimeout(event.request, 4500)
        .then((res) => {
          if (res && res.ok) {
            const clone = res.clone();
            caches.open(CACHE_NAME).then((c) => c.put(event.request, clone)).catch(() => {});
          }
          return res;
        })
        .catch(() => caches.match(event.request))
    );
    return;
  }

  if (event.request.mode === 'navigate') {
    event.respondWith(
      fetchWithTimeout(event.request, 4000)
        .then((res) => {
          if (res && res.ok && !hasShareParam) {
            const clone = res.clone();
            caches.open(CACHE_NAME).then((cache) => cache.put('./index.html', clone)).catch(() => {});
          }
          return res;
        })
        .catch(() => caches.match('./index.html', { ignoreSearch: true }))
    );
    return;
  }

  event.respondWith(
    fetchWithTimeout(event.request, 4000)
      .then((res) => {
        if (res && res.ok && !hasShareParam) {
          const clone = res.clone();
          caches.open(CACHE_NAME).then((cache) => cache.put(event.request, clone)).catch(() => {});
        }
        return res;
      })
      .catch(() => caches.match(event.request))
  );
});

function sanitizePushTargetUrl(rawUrl, scopeUrl) {
  try {
    const scope = new URL(scopeUrl);
    const resolved = new URL(String(rawUrl || './?open=morning'), scope);
    if (resolved.origin !== scope.origin || !resolved.pathname.startsWith(scope.pathname)) {
      return new URL('./?open=morning', scope).href;
    }
    return resolved.href;
  } catch (e) {
    return scopeUrl;
  }
}

self.addEventListener('push', (event) => {
  let payload = {
    title: 'Social Manager',
    body: 'عندك تحديث جديد في حساباتك.',
    tag: 'smm-general',
    target: 'morning',
    url: './?open=morning'
  };
  try {
    if (event.data) {
      const parsed = event.data.json();
      if (parsed && typeof parsed === 'object') payload = Object.assign(payload, parsed);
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
      url: sanitizePushTargetUrl(payload.url, self.registration.scope),
      target: String(payload.target || 'morning').replace(/[^a-z0-9_-]/gi, '')
    }
  };
  event.waitUntil(self.registration.showNotification(payload.title || 'Social Manager', options));
});

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const data = (event.notification && event.notification.data) || {};
  const target = data.target || 'morning';
  const fullUrl = sanitizePushTargetUrl(data.url || ('./?open=' + encodeURIComponent(target)), self.registration.scope);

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
      if (self.clients.openWindow) return self.clients.openWindow(fullUrl);
      return null;
    })
  );
});
