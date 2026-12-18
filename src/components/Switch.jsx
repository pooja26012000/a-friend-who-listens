// An on/off switch with its name and a short explanation.
export default function Switch({ id, name, hint, on, disabled = false, onChange }) {
  return (
    <div className="settings__row">
      <div className="settings__label">
        <h2 className="settings__name" id={`${id}-label`}>{name}</h2>
        <p className="settings__hint" id={`${id}-hint`}>{hint}</p>
      </div>
      <button
        type="button"
        role="switch"
        aria-checked={on}
        aria-labelledby={`${id}-label`}
        aria-describedby={`${id}-hint`}
        className={`switch${on ? ' is-on' : ''}`}
        disabled={disabled}
        onClick={() => onChange(!on)}
      >
        <span className="switch__track" aria-hidden="true">
          <span className="switch__knob" />
        </span>
      </button>
    </div>
  );
}
