// Small, always-visible way out on the Talk and Reply screens.
export default function CrisisLink({ onOpen }) {
  return (
    <button type="button" className="crisis-link" onClick={onOpen}>
      Need to talk to someone now?
    </button>
  );
}
