// Small things kept on this phone only. Most are here because the service worker needs them too (it
// can't read localStorage):
//   showStep     true if her step may appear in notifications
//   stepsOff     true if Tiny steps is off
//   lastCheckIn  the last local date a check in arrived
//   quietUntil   no check in before this local date (no reason is kept). Removed once it passes.
//   voiceNormal  how loud she usually is and how much she pauses (voice.js). Never sent anywhere.

const STORE = 'kv';

function run(mode, fn) {
  return new Promise((resolve, reject) => {
    const open = indexedDB.open('afwl-checkin', 1);
    open.onupgradeneeded = () => open.result.createObjectStore(STORE);
    open.onerror = () => reject(open.error);
    open.onsuccess = () => {
      const tx = open.result.transaction(STORE, mode);
      const req = fn(tx.objectStore(STORE));
      tx.oncomplete = () => {
        open.result.close();
        resolve(req.result);
      };
      tx.onerror = tx.onabort = () => {
        open.result.close();
        reject(tx.error);
      };
    };
  });
}

export const kv = {
  get: (key) => run('readonly', (s) => s.get(key)),
  set: (key, value) => run('readwrite', (s) => s.put(value, key)),
  remove: (key) => run('readwrite', (s) => s.delete(key)),
  clear: () => run('readwrite', (s) => s.clear()),
};
