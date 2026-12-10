// The only things this app keeps on her phone (in localStorage): that she read the
// first-run screen, and her invite code. Nothing she says is stored.

const KEYS = {
  disclosure: 'afwl.disclosureAccepted',
  code: 'afwl.inviteCode',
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
};
