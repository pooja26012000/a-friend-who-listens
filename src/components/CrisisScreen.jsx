import { useEffect, useRef } from 'react';
import { MessageIcon, PhoneIcon } from './Icons.jsx';

// Fixed text only. No generated text ever appears on this screen.
export default function CrisisScreen({ onBack }) {
  const headingRef = useRef(null);

  useEffect(() => {
    headingRef.current?.focus();
  }, []);

  return (
    <main className="screen crisis">
      <h1 className="crisis__title" ref={headingRef} tabIndex={-1}>
        You don't have to carry this alone.
      </h1>
      <p className="crisis__text">
        It sounds like things feel really heavy right now. Please reach out to someone who can talk with you.
      </p>

      <section className="card crisis__card" aria-labelledby="crisis-us">
        <h2 id="crisis-us" className="eyebrow">United States</h2>
        <p className="crisis__line">Call or text 988 (Suicide and Crisis Lifeline)</p>
        <div className="crisis__actions">
          <a className="call-button" href="tel:988">
            <PhoneIcon />
            Call 988
          </a>
          <a className="call-button call-button--outline" href="sms:988">
            <MessageIcon />
            Text 988
          </a>
        </div>
      </section>

      <section className="card crisis__card" aria-labelledby="crisis-in">
        <h2 id="crisis-in" className="eyebrow">India</h2>
        <p className="crisis__line">Tele-MANAS. Free, 24 hours, many languages.</p>
        <div className="crisis__actions crisis__actions--stack">
          <a className="call-button" href="tel:14416">
            <PhoneIcon />
            Call 14416
          </a>
          <a className="call-button call-button--outline" href="tel:18008914416">
            <PhoneIcon />
            Call 1-800-891-4416
          </a>
        </div>
      </section>

      <p className="crisis__emergency">If you are in immediate danger, call 911 in the US or 112 in India.</p>

      <button type="button" className="secondary-button" onClick={onBack}>
        I'm okay, take me back
      </button>
    </main>
  );
}
