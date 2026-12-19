import { useState } from 'react';
import Switch from './Switch.jsx';

// Off by default. Turning it on explains it first.
export default function MoodSettings({ on, onChange }) {
  const [asking, setAsking] = useState(false);

  const flip = (wanted) => {
    if (wanted && !on) setAsking(true);
    else {
      setAsking(false);
      if (on) onChange(false);
    }
  };

  return (
    <section className="card settings__checkins">
      <Switch id="mood" name="Notice how I sound" hint="For voice notes only. A guess you can confirm, change or skip." on={on || asking} onChange={flip} />
      {asking && !on && (
        <>
          <p className="settings__hint" role="status">
            I can listen to how you sound, not just what you say. It's a guess, you always confirm, and your recording isn't kept.
          </p>
          <div className="settings__confirm">
            <button
              type="button"
              className="primary-button"
              onClick={() => {
                setAsking(false);
                onChange(true);
              }}
            >
              Turn on
            </button>
            <button type="button" className="secondary-button" onClick={() => setAsking(false)}>
              Not now
            </button>
          </div>
        </>
      )}
    </section>
  );
}
