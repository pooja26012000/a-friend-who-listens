import { useState } from 'react';
import { DEFAULT_MINUTE, timeLabel } from '../checkins.js';
import { checkInSupport } from '../push.js';
import CheckInProblem from './CheckInProblem.jsx';
import Switch from './Switch.jsx';

const TIMES = Array.from({ length: 96 }, (_, i) => i * 15);

// Off by default. She flips the switch, picks a time, and only then does the phone ask permission.
export default function CheckInSettings({ minute, showStep, onTurnOn, onTurnOff, onChangeTime, onChangeShowStep }) {
  const isOn = minute !== null;
  const [choosing, setChoosing] = useState(false);
  const [chosen, setChosen] = useState(DEFAULT_MINUTE);
  const [busy, setBusy] = useState(false);
  const [problem, setProblem] = useState(null);

  const flip = async (on) => {
    setProblem(null);
    if (on) {
      const support = checkInSupport();
      if (support === 'ok') setChoosing(true);
      else setProblem(support);
      return;
    }
    setChoosing(false);
    if (isOn) {
      setBusy(true);
      await onTurnOff();
      setBusy(false);
    }
  };

  const confirm = async () => {
    setBusy(true);
    const result = await onTurnOn(chosen);
    setBusy(false);
    if (result === 'ok') setChoosing(false);
    else setProblem(result);
  };

  return (
    <section className="card settings__checkins">
      <Switch
        id="checkin"
        name="Check in on me"
        hint="One gentle message a day, and none on days you've already written."
        on={isOn || choosing}
        disabled={busy}
        onChange={flip}
      />

      {(isOn || choosing) && (
        <>
          <label className="checkin__time">
            <span>Around</span>
            <select
              value={isOn ? minute : chosen}
              onChange={(e) => (isOn ? onChangeTime(Number(e.target.value)) : setChosen(Number(e.target.value)))}
            >
              {TIMES.map((m) => (
                <option key={m} value={m}>{timeLabel(m)}</option>
              ))}
            </select>
          </label>
          <Switch
            id="showstep"
            name="Show my step in notifications"
            hint="Turning this on shows your step on the lock screen, where others may see it."
            on={showStep}
            onChange={onChangeShowStep}
          />
        </>
      )}

      {choosing && !isOn && (
        <button type="button" className="primary-button checkin__confirm" onClick={confirm} disabled={busy}>
          {busy ? 'Setting up...' : 'Turn on check ins'}
        </button>
      )}
      {problem && <CheckInProblem reason={problem} />}
    </section>
  );
}
