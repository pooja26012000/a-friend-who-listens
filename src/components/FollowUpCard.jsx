import { followUpText } from '../checkins.js';

// The step card again, a day later. Not yet closes it quietly and it is never brought up again.
export default function FollowUpCard({ followUp, onDone, onNotYet }) {
  return (
    <section className="step-card" aria-labelledby="followup-title">
      <h2 id="followup-title" className="step-card__eyebrow">One tiny step</h2>
      <p className="step-card__text">{followUpText(followUp.entry.tinyStep)}</p>
      {followUp.message ? (
        <p className="step-card__done" role="status">{followUp.message}</p>
      ) : (
        <div className="step-card__actions">
          <button type="button" className="step-button step-button--done" onClick={onDone}>Done</button>
          <button type="button" className="step-button step-button--later" onClick={onNotYet}>Not yet</button>
        </div>
      )}
    </section>
  );
}
