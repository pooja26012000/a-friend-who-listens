// First run, shown once before the invite code. Fixed wording.
export default function DisclosureScreen({ onAccept }) {
  return (
    <main className="screen intro">
      <p className="intro__brand">A friend who listens</p>
      <h1 className="intro__title">A private place to say what's on your mind. I listen, I don't fix.</h1>

      <div className="intro__points">
        <section className="card intro__point">
          <h2 className="eyebrow">What I am</h2>
          <p className="intro__text">I'm an AI, not a person and not a therapist. I can't help in an emergency.</p>
        </section>
        <section className="card intro__point">
          <h2 className="eyebrow">Where your words go</h2>
          <p className="intro__text">
            What you say is sent to an AI service to write a reply, and isn't kept there or by this app.
          </p>
        </section>
      </div>

      <button type="button" className="primary-button intro__button" onClick={onAccept}>
        I understand
      </button>
    </main>
  );
}
