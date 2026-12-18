import { BackIcon } from './Icons.jsx';
import CrisisLink from './CrisisLink.jsx';
import FollowUpCard from './FollowUpCard.jsx';

// Where a step follow up notification opens.
export default function FollowUpScreen({ followUp, onDone, onNotYet, onOpenCrisis, onBack }) {
  return (
    <main className="screen reply">
      <div className="reply__top">
        <button type="button" className="icon-button" aria-label="Back" onClick={onBack}>
          <BackIcon />
        </button>
      </div>
      <FollowUpCard followUp={followUp} onDone={onDone} onNotYet={onNotYet} />
      <div className="reply__footer">
        <CrisisLink onOpen={onOpenCrisis} />
        <p className="footer-note">I'm an AI, not a person or a therapist.</p>
      </div>
    </main>
  );
}
