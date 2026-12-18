import InstallSteps from './InstallSteps.jsx';

const PROBLEMS = {
  install: 'Check ins only work from the app on your Home Screen. The Home Screen app starts fresh, so notes you made here stay here.',
  denied: "Notifications are off for this app. You can turn them on in your phone's settings, then try again.",
  unsupported: "This browser can't send check ins.",
  failed: "I couldn't set that up just now. Try again in a little while.",
};

// Why check ins couldn't be turned on, and what to do.
export default function CheckInProblem({ reason }) {
  return (
    <div className="checkin__problem" role="status">
      <p className="settings__hint">{PROBLEMS[reason]}</p>
      {reason === 'install' && <InstallSteps />}
    </div>
  );
}
