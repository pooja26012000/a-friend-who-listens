// Signing this phone up for check ins, and off again. Sends only the notification address, time, time
// zone and, if she already wrote today, the date to start from.

import { deleteCheckIns, getPushKey, putCheckIns, syncCheckIns } from './api.js';
import { isInstalled, store } from './storage.js';

// 'ok', 'install' (iPhone in a browser tab: notifications only work from the Home Screen) or 'unsupported'.
export function checkInSupport() {
  const ua = navigator.userAgent;
  const apple = /iPhone|iPad|iPod/.test(ua) || (/Macintosh/.test(ua) && navigator.maxTouchPoints > 1);
  if (apple && !isInstalled()) return 'install';
  return 'PushManager' in window && 'Notification' in window && 'serviceWorker' in navigator ? 'ok' : 'unsupported';
}

const timeZone = () => Intl.DateTimeFormat().resolvedOptions().timeZone;
const base64url = (buffer) => btoa(String.fromCharCode(...new Uint8Array(buffer))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');

async function manager() {
  const ready = await Promise.race([
    navigator.serviceWorker.ready,
    new Promise((_, reject) => setTimeout(() => reject(new Error('no service worker')), 8000)),
  ]);
  return ready.pushManager;
}

async function subscribe(code) {
  const push = await manager();
  const { key } = await getPushKey(code);
  let sub = await push.getSubscription();
  if (sub?.options?.applicationServerKey && base64url(sub.options.applicationServerKey) !== key) {
    await sub.unsubscribe();
    sub = null;
  }
  return sub || push.subscribe({ userVisibleOnly: true, applicationServerKey: key });
}

// Call from a tap: phones only show the permission question then. `getStart` gives the first date a
// check in may come, or null. Returns 'ok', or why not.
export async function turnOnCheckIns(code, minute, getStart) {
  const support = checkInSupport();
  if (support !== 'ok') return support;
  if ((await Notification.requestPermission()) !== 'granted') return 'denied';
  try {
    const { endpoint } = await subscribe(code);
    const notBefore = await getStart();
    await putCheckIns(code, { endpoint, minute, tz: timeZone(), ...(notBefore ? { notBefore } : {}) });
    store.setCheckIn({ minute, endpoint });
    store.setCheckInOffPending(false);
    return 'ok';
  } catch {
    return 'failed';
  }
}

// Stops at once on this phone, and deletes her details from the server. If the server can't be
// reached, the app tries again the next time it opens.
export async function turnOffCheckIns(code) {
  store.setCheckIn(null);
  store.setCheckInOffPending(true);
  try {
    await (await (await manager()).getSubscription())?.unsubscribe();
  } catch {
    // The server side below still stops them.
  }
  await finishTurningOff(code);
}

export async function finishTurningOff(code) {
  if (!store.checkInOffPending()) return;
  try {
    await deleteCheckIns(code);
    store.setCheckInOffPending(false);
  } catch {
    // Offline: tried again when the app opens.
  }
}

// When the app opens, or the time changes: pass on a new address, time or time zone.
// Returns false if check ins are no longer on for this phone.
export async function refreshCheckIns(code) {
  const saved = store.checkIn();
  if (!saved) return false;
  if (Notification.permission !== 'granted') {
    await turnOffCheckIns(code);
    return false;
  }
  const { endpoint } = await subscribe(code);
  const { on } = await syncCheckIns(code, { endpoint, previous: saved.endpoint, minute: saved.minute, tz: timeZone() });
  store.setCheckIn(on ? { ...saved, endpoint } : null);
  return on;
}
