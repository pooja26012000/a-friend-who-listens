import { useState } from 'react';
import { BackIcon } from './Icons.jsx';

export default function SettingsScreen({ stepsOn, onToggleSteps, fullNotes, onChangeNotes, onLookBack, onReadAgain, onDeleteEverything, onOpenCrisis, onBack }) {
  const [confirming, setConfirming] = useState(false);
  const [deleting, setDeleting] = useState(false);

  const confirmDelete = async () => {
    setDeleting(true);
    await onDeleteEverything();
  };

  return (
    <main className="screen settings">
      <div className="reply__top">
        <button type="button" className="icon-button" aria-label="Back" onClick={onBack}>
          <BackIcon />
        </button>
        <h1 className="settings__title">Settings</h1>
      </div>

      <section className="card settings__row">
        <div className="settings__label">
          <h2 className="settings__name" id="steps-label">Tiny steps</h2>
          <p className="settings__hint" id="steps-hint">Show one small step from what you said, when there is one.</p>
        </div>
        <button
          type="button"
          role="switch"
          aria-checked={stepsOn}
          aria-labelledby="steps-label"
          aria-describedby="steps-hint"
          className={`switch${stepsOn ? ' is-on' : ''}`}
          onClick={() => onToggleSteps(!stepsOn)}
        >
          <span className="switch__track" aria-hidden="true">
            <span className="switch__knob" />
          </span>
        </button>
      </section>

      <fieldset className="card settings__notes">
        <legend className="settings__name">Show my notes as</legend>
        <div className="settings__choices">
          {[
            [false, 'Key points'],
            [true, 'Full text'],
          ].map(([value, label]) => (
            <label key={label} className={`choice${fullNotes === value ? ' is-on' : ''}`}>
              <input type="radio" name="notes-as" checked={fullNotes === value} onChange={() => onChangeNotes(value)} />
              {label}
            </label>
          ))}
        </div>
        <p className="settings__hint" role="status">
          {fullNotes
            ? 'From your next note, "What you said" shows everything, word for word.'
            : 'From your next note, "What you said" shows a few short points. You can still open the full note.'}
        </p>
      </fieldset>

      <section className="card settings__list">
        <button type="button" className="settings__item" onClick={onLookBack}>
          Look back at your last 14 days
        </button>
        <button type="button" className="settings__item" onClick={onReadAgain}>
          Read again: what this app is
        </button>
        <button type="button" className="settings__item" onClick={onOpenCrisis}>
          Need to talk to someone now?
        </button>
      </section>

      <section className="card settings__danger" aria-labelledby="delete-title">
        <h2 className="settings__name" id="delete-title">Delete everything</h2>
        {confirming ? (
          <>
            <p className="settings__hint" role="alert">This deletes all your notes on this phone. It can't be undone.</p>
            <div className="settings__confirm">
              <button type="button" className="primary-button" onClick={confirmDelete} disabled={deleting}>
                {deleting ? 'Deleting...' : 'Delete everything'}
              </button>
              <button type="button" className="secondary-button" onClick={() => setConfirming(false)} disabled={deleting}>
                Cancel
              </button>
            </div>
          </>
        ) : (
          <>
            <p className="settings__hint">Removes every note and setting on this phone. Your invite code stays.</p>
            <button type="button" className="secondary-button settings__delete" onClick={() => setConfirming(true)}>
              Delete everything
            </button>
          </>
        )}
      </section>
    </main>
  );
}
