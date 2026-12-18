import { useRef } from 'react';
import { greeting, clock } from '../format.js';
import { LIMITS } from '../api.js';
import { CheckIcon, MicIcon, SendIcon, SettingsIcon } from './Icons.jsx';
import CrisisLink from './CrisisLink.jsx';
import FollowUpCard from './FollowUpCard.jsx';
import { MESSAGES } from '../api.js';

// notice: { message, actions } where actions can include 'retry' and 'type'.
export default function TalkScreen({ recorder, text, onTextChange, onSubmitText, notice, onClearNotice, onOpenCrisis, onOpenSettings, onLookBack, receipt, waiting, onTryAgain, followUp, onFollowUpDone, onFollowUpNotYet }) {
  const inputRef = useRef(null);
  const talkRef = useRef(null);
  const actions = notice?.actions || [];
  const recording = recorder.state === 'recording';
  const secondsLeft = LIMITS.maxAudioSeconds - recorder.seconds;

  // Press and hold. Pointer capture keeps the release working even if her finger slides off.
  const press = (e) => {
    if (e.button !== undefined && e.button !== 0) return;
    e.preventDefault();
    e.currentTarget.setPointerCapture?.(e.pointerId);
    recorder.start();
  };
  const release = () => recorder.stop();

  // Keyboard: hold Space or Enter.
  const keyDown = (e) => {
    if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) {
      e.preventDefault();
      recorder.start();
    }
  };
  const keyUp = (e) => {
    if (e.key === ' ' || e.key === 'Enter') {
      e.preventDefault();
      recorder.stop();
    }
  };

  const submit = (e) => {
    e.preventDefault();
    onSubmitText();
  };

  let label = 'Hold to talk';
  if (recorder.state === 'starting') label = 'Getting ready...';
  if (recording) {
    label = secondsLeft <= 15 ? `${clock(recorder.seconds)} · ${Math.ceil(secondsLeft)} s left` : `${clock(recorder.seconds)} · Release to send`;
  }

  return (
    <main className={`screen talk${recording ? ' is-recording' : ''}${waiting || followUp || receipt ? ' has-card' : ''}`}>
      <div className="talk__top">
        <span className="talk__greeting">{greeting()}</span>
        <button type="button" className="icon-button" aria-label="Settings" onClick={onOpenSettings}>
          <SettingsIcon />
        </button>
      </div>

      <h1 className="talk__title">What's on your mind?</h1>
      <p className="talk__sub">Say as much or as little as you like. I'll just listen.</p>

      <div className="talk__stage">
        <div className="halo">
          <button
            type="button"
            ref={talkRef}
            className="talk-button"
            aria-label="Hold to talk"
            aria-pressed={recording}
            onPointerDown={press}
            onPointerUp={release}
            onPointerCancel={release}
            onContextMenu={(e) => e.preventDefault()}
            onKeyDown={keyDown}
            onKeyUp={keyUp}
          >
            <MicIcon />
          </button>
        </div>
        <span className="talk__label" aria-live="off">
          {recording && <span className="recording-dot" aria-hidden="true" />}
          {label}
        </span>
        <div className="notice" role="status" aria-live="polite">
          {notice?.message && <p className="notice__text">{notice.message}</p>}
          {notice?.message && actions.length > 0 && (
            <div className="notice__actions">
              {actions.includes('retry') && (
                <button
                  type="button"
                  className="chip-button"
                  onClick={() => {
                    onClearNotice();
                    talkRef.current?.focus();
                  }}
                >
                  Try again
                </button>
              )}
              {actions.includes('type') && (
                <button type="button" className="chip-button" onClick={() => inputRef.current?.focus()}>
                  Type instead
                </button>
              )}
            </div>
          )}
        </div>
      </div>

      {waiting && (
        <div className="receipt kept-note">
          <p className="receipt__text">{MESSAGES.kept}</p>
          <button type="button" className="chip-button" onClick={onTryAgain}>
            Try again
          </button>
        </div>
      )}

      {/* One card at a time, so the typing box is never pushed under the footer. */}
      {followUp && !waiting && <FollowUpCard followUp={followUp} onDone={onFollowUpDone} onNotYet={onFollowUpNotYet} />}

      {receipt && !waiting && !followUp && (
        <div className="receipt">
          <span className="receipt__icon" aria-hidden="true">
            <CheckIcon />
          </span>
          <p className="receipt__text">{receipt}</p>
        </div>
      )}

      {!(followUp && !waiting) && (
        <button type="button" className="lookback-link" onClick={onLookBack}>
          Look back at your last 14 days
        </button>
      )}

      <form className="type-form" onSubmit={submit}>
        <label htmlFor="type-entry" className="type-form__label">Or type instead</label>
        <div className="type-form__row">
          <input
            ref={inputRef}
            id="type-entry"
            type="text"
            className="type-form__input"
            placeholder="Type what's on your mind"
            autoComplete="off"
            value={text}
            onChange={(e) => onTextChange(e.target.value)}
          />
          <button type="submit" className="send-button" aria-label="Send">
            <SendIcon />
          </button>
        </div>
      </form>

      <div className="talk__footer">
        <CrisisLink onOpen={onOpenCrisis} />
        <p className="footer-note">I'm an AI, not a person or a therapist. Your entries stay on this phone.</p>
      </div>
    </main>
  );
}
