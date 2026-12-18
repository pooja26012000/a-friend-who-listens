import { useEffect, useRef } from 'react';
import { MESSAGES } from '../api.js';
import { BackIcon } from './Icons.jsx';
import CrisisLink from './CrisisLink.jsx';

// Shown instead of a reply when the safety check couldn't run. Her words are already saved on this
// phone. Fixed text only.
export default function KeptScreen({ record, message, onTryAgain, onOpenCrisis, onBack }) {
  const cardRef = useRef(null);

  useEffect(() => {
    cardRef.current?.focus();
  }, []);

  return (
    <main className="screen reply">
      <div className="reply__top">
        <button type="button" className="icon-button" aria-label="Back" onClick={onBack}>
          <BackIcon />
        </button>
        <span className="reply__meta">Kept on this phone</span>
      </div>

      <section className="card" aria-labelledby="said-title">
        <h2 id="said-title" className="eyebrow">What you said</h2>
        <p className="said__text">{record.transcript}</p>
      </section>

      <section className="share__gentle kept" ref={cardRef} tabIndex={-1}>
        <p>{MESSAGES.kept}</p>
        {message && <p className="kept__message" role="status">{message}</p>}
        <button type="button" className="step-button step-button--done" onClick={onTryAgain}>
          Try again
        </button>
      </section>

      <div className="reply__footer">
        <CrisisLink onOpen={onOpenCrisis} />
        <p className="footer-note">I'm an AI, not a person or a therapist.</p>
      </div>
    </main>
  );
}
