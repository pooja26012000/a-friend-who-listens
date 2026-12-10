import { useEffect, useRef, useState } from 'react';
import { spokenLength } from '../format.js';
import { BackIcon } from './Icons.jsx';
import CrisisLink from './CrisisLink.jsx';

const LONG_NOTE_CHARS = 320;

export default function ReplyScreen({ entry, onBack, onOpenCrisis }) {
  const replyRef = useRef(null);
  const [expanded, setExpanded] = useState(false);
  const isLong = entry.transcript.length > LONG_NOTE_CHARS;

  // Move focus to the reply so screen readers read it first.
  useEffect(() => {
    replyRef.current?.focus();
  }, []);

  const meta = entry.source === 'voice' ? `Just now · voice · ${spokenLength(entry.seconds)}` : 'Just now · typed';

  return (
    <main className="screen reply">
      <div className="reply__top">
        <button type="button" className="icon-button" aria-label="Back" onClick={onBack}>
          <BackIcon />
        </button>
        <span className="reply__meta">{meta}</span>
      </div>

      <section className="card" aria-labelledby="said-title">
        <h2 id="said-title" className="eyebrow">What you said</h2>
        <p className={`said__text${isLong && !expanded ? ' is-clamped' : ''}`}>{entry.transcript}</p>
        {isLong && (
          <button type="button" className="said__toggle" onClick={() => setExpanded(!expanded)} aria-expanded={expanded}>
            {expanded ? 'Show less' : 'Show full note'}
          </button>
        )}
      </section>

      <section className="reply-card" ref={replyRef} tabIndex={-1} aria-label="Reply">
        <p className="reply-card__text">{entry.reply}</p>
      </section>

      <div className="reply__footer">
        <CrisisLink onOpen={onOpenCrisis} />
        <p className="footer-note">I'm an AI, not a person or a therapist.</p>
      </div>
    </main>
  );
}
