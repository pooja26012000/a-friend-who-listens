// Her entries, saved only on this phone in IndexedDB. Nothing here is ever sent to the server.
// A small hand-written helper so no library is needed.
//
// Entry shape:
// { id, createdAt (ISO), source: 'voice'|'text', seconds, transcript, reply,
//   onMind: [], maybeDo: [], tinyStep: string|null,
//   stepStatus: null|'done'|'not_today'|'not_yet', stepDoneAt: ISO|null,
//   lighter: null|'lighter'|'a_bit'|'no',
//   followUpOn: local date she asked to be checked on, followUpShown: true once shown in the app,
//   mood: the mood she confirmed, if any (shared/moods.js). Guesses are never saved,
//   keyPoints: [], themes: []|null, hiddenQuotes: [] (share page quotes she hid),
//   pending: true while it is kept without a reply because the safety check couldn't run }

const DB_NAME = 'afwl';
const DB_VERSION = 1;
const STORE = 'entries';

let dbPromise = null;

function open() {
  if (dbPromise) return dbPromise;
  dbPromise = new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VERSION);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) {
        const store = db.createObjectStore(STORE, { keyPath: 'id', autoIncrement: true });
        store.createIndex('createdAt', 'createdAt');
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
  dbPromise.catch(() => {
    dbPromise = null;
  });
  return dbPromise;
}

function run(mode, fn) {
  return open().then(
    (db) =>
      new Promise((resolve, reject) => {
        const tx = db.transaction(STORE, mode);
        const result = fn(tx.objectStore(STORE));
        tx.oncomplete = () => resolve(result?.result ?? result);
        tx.onerror = () => reject(tx.error);
        tx.onabort = () => reject(tx.error);
      })
  );
}

// Returns the new entry's id.
export function addEntry(entry) {
  return run('readwrite', (store) => store.add(entry));
}

// Merge `changes` into the saved entry.
export function updateEntry(id, changes) {
  return run('readwrite', (store) => {
    const req = store.get(id);
    req.onsuccess = () => {
      if (req.result) store.put({ ...req.result, ...changes });
    };
  });
}

// All entries, oldest first.
export function getAllEntries() {
  return run('readonly', (store) => store.index('createdAt').getAll());
}

export function countEntries() {
  return run('readonly', (store) => store.count());
}

// Removes one entry.
export function deleteEntry(id) {
  return run('readwrite', (store) => store.delete(id));
}

// Removes every entry. Used by "Delete everything".
export function deleteAllEntries() {
  return run('readwrite', (store) => store.clear());
}
