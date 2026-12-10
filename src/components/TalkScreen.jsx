import { useRef } from 'react';
import { greeting, clock } from '../format.js';
import { LIMITS } from '../api.js';
import { MicIcon, SendIcon, SettingsIcon } from './Icons.jsx';

export default function TalkScreen({ recorder, text, onTextChange, onSubmitText, notice, showTypeHint }) {
  const inputRef = useRef(null);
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
    <main className={`screen talk${recording ? ' is-recording' : ''}`}>
      <div className="talk__top">
        <span className="talk__greeting">{greeting()}</span>
        <button type="button" className="icon-button" aria-label="Settings">
          <SettingsIcon />
        </button>
      </div>

      <h1 className="talk__title">What's on your mind?</h1>
      <p className="talk__sub">Say as much or as little as you like. I'll just listen.</p>

      <div className="talk__stage">
        <div className="halo">
          <button
            type="button"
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
        <p className="notice" role="status" aria-live="polite">
          {notice}
          {notice && showTypeHint && (
            <>
              <button type="button" className="text-link" onClick={() => inputRef.current?.focus()}>
                Type instead
              </button>
            </>
          )}
        </p>
      </div>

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

      <p className="footer-note">I'm an AI, not a person or a therapist. Your entries stay on this phone.</p>
    </main>
  );
}
