// Android Chrome's own install prompt. Chrome fires `beforeinstallprompt` when the app can be
// installed (manifest + service worker). We keep it so our install screen can offer a one-tap
// "Install app" button. iPhone Safari never fires it, so there we only show the steps.

let deferred = null;
const listeners = new Set();

window.addEventListener('beforeinstallprompt', (event) => {
  event.preventDefault(); // we show our own screen instead of Chrome's small banner
  deferred = event;
  listeners.forEach((fn) => fn(true));
});

window.addEventListener('appinstalled', () => {
  deferred = null;
  listeners.forEach((fn) => fn(false));
});

export function canPromptInstall() {
  return deferred !== null;
}

export function onInstallAvailable(fn) {
  listeners.add(fn);
  return () => listeners.delete(fn);
}

// Shows Chrome's install dialog. Resolves to true if she accepted.
export async function promptInstall() {
  if (!deferred) return false;
  const event = deferred;
  deferred = null;
  event.prompt();
  const { outcome } = await event.userChoice;
  listeners.forEach((fn) => fn(false));
  return outcome === 'accepted';
}
