import { useEffect, useState } from 'react';
import InstallSteps from './InstallSteps.jsx';
import { canPromptInstall, onInstallAvailable, promptInstall } from '../install.js';

// Shown in a browser tab right after the disclosure and invite code, before her first entry.
export default function InstallScreen({ onContinueInBrowser }) {
  const [canInstall, setCanInstall] = useState(canPromptInstall);
  const [installed, setInstalled] = useState(false);

  useEffect(() => onInstallAvailable(setCanInstall), []);

  const install = async () => {
    if (await promptInstall()) setInstalled(true);
  };

  return (
    <main className="screen intro">
      <p className="intro__brand">A friend who listens</p>
      <h1 className="intro__title">Add me to your Home Screen so your notes stay safe on this phone.</h1>
      <p className="talk__sub">
        Notes you make in the browser stay in the browser. The Home Screen app starts fresh, so adding it now, before your
        first note, keeps everything in one place.
      </p>

      <section className="card install__steps" aria-label="How to add to your Home Screen">
        <InstallSteps />
      </section>

      {installed && (
        <p className="install__done" role="status">
          Added. Open me from your Home Screen.
        </p>
      )}

      <div className="install__actions">
        {canInstall && !installed && (
          <button type="button" className="primary-button" onClick={install}>
            Install app
          </button>
        )}
        <button type="button" className="secondary-button" onClick={onContinueInBrowser}>
          Continue in browser for now
        </button>
      </div>
    </main>
  );
}
