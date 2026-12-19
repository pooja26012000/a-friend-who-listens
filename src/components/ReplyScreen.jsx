import { useEffect, useRef, useState } from 'react';
import { spokenLength } from '../format.js';
import { BackIcon } from './Icons.jsx';
import CrisisLink from './CrisisLink.jsx';
import CheckTomorrow from './CheckTomorrow.jsx';
import MoodCard from './MoodCard.jsx';
import HomeScreenCard from './HomeScreenCard.jsx';

const LONG_NOTE_CHARS = 320;

const LIGHTER = [
  ['lighter', 'Lighter'],
  ['a_bit', 'A bit'],
  ['no', 'No'],
];

// The Reply screen, from design/Reply.html.
export default function ReplyScreen({
  entry,
  stepsOn,
  fullNotes,
  showNudge,
  checkIn,
  mood,
  doneMessage,
  showHomeCard,
  onHomeCardClose,
  onStepDone,
  onStepNotToday,
  onLighter,
  onBack,
  onOpenCrisis,
}) {
  const replyRef = useRef(null);
  const [expanded, setExpanded] = useState(false);
  const keyPoints = fullNotes ? [] : entry.keyPoints || [];
  const showPoints = keyPoints.length > 0 && !expanded;
  // Without key points (setting is Full text, or the sort failed) long notes are shortened instead.
  const isLong = entry.transcript.length > LONG_NOTE_CHARS;
  const canToggle = keyPoints.length > 0 || isLong;

  // Move focus to the reply so screen readers read it first.
  useEffect(() => {
    replyRef.current?.focus();
  }, []);

  const meta = entry.source === 'voice' ? `Just now · voice · ${spokenLength(entry.seconds)}` : 'Just now · typed';
  const onMind = entry.onMind || [];
  const maybeDo = entry.maybeDo || [];
  const showStep = stepsOn && entry.tinyStep && entry.stepStatus !== 'not_today';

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
        {showPoints ? (
          <ul className="said__points">
            {keyPoints.map((point) => (
              <li key={point}>{point}</li>
            ))}
          </ul>
        ) : (
          <p className={`said__text${isLong && !expanded ? ' is-clamped' : ''}`}>{entry.transcript}</p>
        )}
        {canToggle && (
          <button type="button" className="said__toggle" onClick={() => setExpanded(!expanded)} aria-expanded={expanded}>
            {!expanded ? 'Show full note' : keyPoints.length > 0 ? 'Show key points' : 'Show less'}
          </button>
        )}
      </section>

      <section className="reply-card" ref={replyRef} tabIndex={-1} aria-label="Reply">
        <p className="reply-card__text">{entry.reply}</p>
      </section>

      {showNudge && <p className="nudge">Is there someone you'd want to tell this to?</p>}

      {mood && <MoodCard {...mood} />}

      {(onMind.length > 0 || maybeDo.length > 0) && (
        <div className={`lists${onMind.length && maybeDo.length ? '' : ' lists--single'}`}>
          {onMind.length > 0 && (
            <section className="card list-card" aria-labelledby="mind-title">
              <h2 id="mind-title" className="eyebrow">On your mind</h2>
              <ul className="list-card__items">
                {onMind.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </section>
          )}
          {maybeDo.length > 0 && (
            <section className="card list-card" aria-labelledby="do-title">
              <h2 id="do-title" className="eyebrow">Maybe do</h2>
              <ul className="list-card__items">
                {maybeDo.map((item) => (
                  <li key={item}>{item}</li>
                ))}
              </ul>
            </section>
          )}
        </div>
      )}

      {showStep && (
        <section className="step-card" aria-labelledby="step-title">
          <h2 id="step-title" className="step-card__eyebrow">One tiny step</h2>
          <p className="step-card__text">{entry.tinyStep.replace(/[.!]+$/, '')}. Just one.</p>
          {entry.stepStatus === 'done' ? (
            <p className="step-card__done" role="status">
              {doneMessage || 'Done.'}
            </p>
          ) : (
            <div className="step-card__actions">
              <button type="button" className="step-button step-button--done" onClick={onStepDone}>
                Done
              </button>
              <button type="button" className="step-button step-button--later" onClick={onStepNotToday}>
                Not today
              </button>
            </div>
          )}
        </section>
      )}

      {showStep && !entry.stepStatus && entry.id !== null && <CheckTomorrow asked={Boolean(entry.followUpOn)} {...checkIn} />}

      <section className="card" aria-labelledby="lighter-title">
        <h2 id="lighter-title" className="lighter__title">Do you feel a little lighter?</h2>
        {entry.lighter ? (
          <p className="lighter__thanks" role="status">Thank you.</p>
        ) : (
          <div className="lighter__options">
            {LIGHTER.map(([value, label]) => (
              <button key={value} type="button" className="lighter-button" onClick={() => onLighter(value)}>
                {label}
              </button>
            ))}
          </div>
        )}
      </section>

      {showHomeCard && <HomeScreenCard onClose={onHomeCardClose} />}

      <div className="reply__footer">
        <CrisisLink onOpen={onOpenCrisis} />
        <p className="footer-note">I'm an AI, not a person or a therapist.</p>
      </div>
    </main>
  );
}
