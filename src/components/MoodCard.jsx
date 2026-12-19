import { useEffect } from 'react';
import { MOODS } from '../../shared/moods.js';

// From design/Reply.html. A guess about how this entry sounded, which she confirms, changes or skips.
// The guess itself is never saved.
export default function MoodCard({ guess, answer, learning, onShown, onAnswer, onSkip }) {
  useEffect(() => {
    onShown();
  }, []);

  return (
    <section className="card" aria-labelledby="mood-title">
      <h2 id="mood-title" className="lighter__title">This sounded a bit {MOODS[guess].toLowerCase()}. Is that right?</h2>
      {answer ? (
        <p className="lighter__thanks" role="status">Thank you.</p>
      ) : (
        <>
          <div className="mood__options">
            <button type="button" className="mood-chip mood-chip--yes" onClick={() => onAnswer(guess)}>
              Yes
            </button>
            {Object.entries(MOODS)
              .filter(([mood]) => mood !== guess)
              .map(([mood, label]) => (
                <button key={mood} type="button" className="mood-chip" onClick={() => onAnswer(mood)}>
                  {label}
                </button>
              ))}
            <button type="button" className="mood-chip" onClick={onSkip}>
              Skip
            </button>
          </div>
          <p className="mood__note">Only what you choose is saved.{learning && ' Still learning how you usually sound.'}</p>
        </>
      )}
    </section>
  );
}
