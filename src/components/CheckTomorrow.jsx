import { useState } from 'react';
import { timeLabel } from '../checkins.js';
import CheckInProblem from './CheckInProblem.jsx';

// Small optional link under the tiny step.
export default function CheckTomorrow({ asked, minute, showStep, onAsk }) {
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState(null);

  if (asked && minute !== null) {
    return (
      <p className="checkin__asked" role="status">
        Okay. I'll check on you tomorrow, around {timeLabel(minute)}.
        {!showStep && " Your step won't show on the lock screen unless you turn that on in Settings."}
      </p>
    );
  }

  const ask = async () => {
    setBusy(true);
    setProblem(null);
    const result = await onAsk();
    setBusy(false);
    if (result !== 'ok') setProblem(result);
  };

  return (
    <div className="checkin__ask">
      <button type="button" className="share__find" onClick={ask} disabled={busy}>
        Check on me tomorrow
      </button>
      {problem && <CheckInProblem reason={problem} />}
    </div>
  );
}
