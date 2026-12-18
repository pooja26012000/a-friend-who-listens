// Small settings kept in localStorage. Her entries live in IndexedDB (see db.js).
// Nothing she says is stored here.

const KEYS = {
  disclosure: 'afwl.disclosureAccepted',
  code: 'afwl.inviteCode',
  stepsOff: 'afwl.stepsOff',
  homeCardDone: 'afwl.homeCardDone',
  continueInBrowser: 'afwl.continueInBrowser',
  fullNotes: 'afwl.fullNotes',
  nudgedAt: 'afwl.nudgedAt',
};

function get(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

function set(key, value) {
  try {
    if (value === null) localStorage.removeItem(key);
    else localStorage.setItem(key, value);
  } catch {
    // Private mode or storage full: the app still works for this visit.
  }
}

export const store = {
  hasAcceptedDisclosure: () => get(KEYS.disclosure) === '1',
  acceptDisclosure: () => set(KEYS.disclosure, '1'),
  getCode: () => get(KEYS.code),
  setCode: (code) => set(KEYS.code, code),
  clearCode: () => set(KEYS.code, null),
  stepsOn: () => get(KEYS.stepsOff) !== '1',
  setStepsOn: (on) => set(KEYS.stepsOff, on ? null : '1'),
  showFullNotes: () => get(KEYS.fullNotes) === '1',
  setShowFullNotes: (full) => set(KEYS.fullNotes, full ? '1' : null),
  nudgedAt: () => get(KEYS.nudgedAt),
  setNudgedAt: (iso) => set(KEYS.nudgedAt, iso),
  homeCardDone: () => get(KEYS.homeCardDone) === '1',
  setHomeCardDone: () => set(KEYS.homeCardDone, '1'),
  continuedInBrowser: () => get(KEYS.continueInBrowser) === '1',
  setContinueInBrowser: () => set(KEYS.continueInBrowser, '1'),

  // "Delete everything": every setting except the invite code.
  clearAllExceptCode: () => {
    for (const [name, key] of Object.entries(KEYS)) if (name !== 'code') set(key, null);
  },
};

// Running from the Home Screen (not a browser tab)?
export function isInstalled() {
  return window.matchMedia?.('(display-mode: standalone)').matches || window.navigator.standalone === true;
}

// Ask the browser to keep our storage. Safari grants this mainly to Home Screen apps.
export async function askToPersist() {
  try {
    if (navigator.storage?.persist && !(await navigator.storage.persisted())) await navigator.storage.persist();
  } catch {
    // Not supported: nothing to do.
  }
}
