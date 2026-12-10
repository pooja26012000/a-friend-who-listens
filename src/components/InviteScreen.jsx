import { useState } from 'react';
import { checkCode, MESSAGES } from '../api.js';
import { normaliseCode } from '../format.js';

// Asked once. The code is kept on this phone and sent with every entry.
export default function InviteScreen({ onValid, initialMessage = '' }) {
  const [code, setCode] = useState('');
  const [message, setMessage] = useState(initialMessage);
  const [checking, setChecking] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    const clean = normaliseCode(code);
    if (!clean) return;
    setChecking(true);
    setMessage('');
    try {
      await checkCode(clean);
      onValid(clean);
    } catch (err) {
      setMessage(err.message || MESSAGES.badCode);
      setChecking(false);
    }
  };

  return (
    <main className="screen intro">
      <p className="intro__brand">A friend who listens</p>
      <h1 className="intro__title">Your invite code</h1>
      <p className="talk__sub">Enter the code you were given. You only need to do this once on this phone.</p>

      <form className="invite-form" onSubmit={submit}>
        <label htmlFor="invite-code" className="type-form__label">Invite code</label>
        <input
          id="invite-code"
          className="type-form__input invite-form__input"
          type="text"
          autoComplete="off"
          autoCapitalize="characters"
          autoCorrect="off"
          spellCheck="false"
          placeholder="ABCD-2345"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          aria-describedby="invite-message"
        />
        <p id="invite-message" className="invite-form__message" role="status" aria-live="polite">
          {message}
        </p>
        <button type="submit" className="primary-button" disabled={checking}>
          {checking ? 'Checking...' : 'Continue'}
        </button>
      </form>
    </main>
  );
}
