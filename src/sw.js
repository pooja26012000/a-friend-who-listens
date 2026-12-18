// Service worker: lets Android Chrome install the app, caches ONLY the app shell (the page, scripts,
// styles, manifest and icons), and writes check in notifications on her phone.
// Built to /sw.js by vite.sw.config.js.
//
// It never caches or stores anything she says or any reply:
// - /api/* is never touched (her entries and replies only travel through /api).
// - Only same-origin GET requests are handled. POST requests are never intercepted.
// - Only successful responses for app files are cached.

import { checkInText, localDay, pickFollowUp } from './checkins.js';
import { getAllEntries } from './db.js';
import { kv } from './kv.js';

const CACHE = 'afwl-shell-v1';
const SHELL = ['/', '/manifest.webmanifest', '/icons/icon-192.png', '/icons/icon-512.png', '/icons/apple-touch-icon.png'];

self.addEventListener('install', (event) => {
  event.waitUntil(caches.open(CACHE).then((cache) => cache.addAll(SHELL)));
  self.skipWaiting();
});

self.addEventListener('activate', (event) => {
  // Remove caches from older versions of this file.
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim())
  );
});

function isAppShell(url) {
  return url.pathname === '/' || url.pathname.startsWith('/assets/') || url.pathname.startsWith('/icons/') || url.pathname === '/manifest.webmanifest';
}

self.addEventListener('fetch', (event) => {
  const { request } = event;
  if (request.method !== 'GET') return; // never touch entries
  const url = new URL(request.url);
  if (url.origin !== self.location.origin) return; // fonts etc. go straight to the network
  if (url.pathname.startsWith('/api/')) return; // never touch the API

  // Opening the app: try the network first so a new version shows at once; cached page only offline.
  // The page is the same empty app shell for everyone; it never contains her words.
  if (request.mode === 'navigate') {
    event.respondWith(
      fetch(request)
        .then((res) => {
          if (res.ok && res.type === 'basic') {
            const copy = res.clone();
            caches.open(CACHE).then((cache) => cache.put('/', copy));
          }
          return res;
        })
        .catch(() => caches.match('/'))
    );
    return;
  }

  // App files (scripts and styles have unique names per build): cache first.
  if (isAppShell(url)) {
    event.respondWith(
      caches.match(request).then(
        (hit) =>
          hit ||
          fetch(request).then((res) => {
            if (res.ok && res.type === 'basic') {
              const copy = res.clone();
              caches.open(CACHE).then((cache) => cache.put(request, copy));
            }
            return res;
          })
      )
    );
  }
});

// ---------- Check ins ----------
// The server's push is empty. The words are chosen here, from entries that never leave this phone.

async function showCheckIn() {
  const now = new Date();
  let step = null;
  let showStep = false;
  try {
    const tooSlow = new Promise((_, reject) => setTimeout(() => reject(new Error('slow')), 4000));
    const [entries, show, stepsOff] = await Promise.race([Promise.all([getAllEntries(), kv.get('showStep'), kv.get('stepsOff')]), tooSlow]);
    step = stepsOff ? null : pickFollowUp(entries, now);
    showStep = show === true;
  } catch {
    // Can't read her entries: say one of the quiet lines. Something must always be shown, or Apple
    // cancels notifications for the app.
  }
  await self.registration.showNotification('A friend who listens', {
    body: checkInText({ step: step?.tinyStep, showStep, now }),
    tag: 'check-in', // a new one replaces an old one, so they never pile up
    icon: '/icons/icon-192.png',
    data: { entryId: step?.id ?? null },
  });
  await kv.set('lastCheckIn', localDay(now)).catch(() => {});
}

self.addEventListener('push', (event) => event.waitUntil(showCheckIn()));

self.addEventListener('notificationclick', (event) => {
  event.notification.close();
  const entryId = event.notification.data?.entryId ?? null;
  event.waitUntil(
    (async () => {
      const [open] = await self.clients.matchAll({ type: 'window', includeUncontrolled: true });
      if (open) {
        open.postMessage({ type: 'check-in', entryId });
        await open.focus();
      } else {
        // After a #, so even this number is never sent to the server.
        await self.clients.openWindow(`/#check-in${entryId === null ? '' : `-${entryId}`}`);
      }
    })()
  );
});
