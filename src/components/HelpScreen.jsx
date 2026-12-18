import { BackIcon } from './Icons.jsx';

// Official sources only, chosen by Pooja (DECISION_LOG.md, 2026-12-17). Checked in a browser that day.
const PLACES = [
  {
    country: 'United States',
    links: [
      { name: '988 Lifeline', href: 'https://988lifeline.org/', about: 'Call, text or chat with a trained person, any time. Free. Also for when you just need someone to talk to.' },
      { name: 'NIMH: find help', href: 'https://www.nimh.nih.gov/health/find-help', about: 'How to find someone to see regularly, and how to tell if they are right for you.' },
    ],
  },
  {
    country: 'India',
    links: [
      { name: 'Tele-MANAS', href: 'https://telemanas.mohfw.gov.in/home', about: 'The government helpline, 14416 or 1-800-891-4416. Free, 24 hours, many languages.' },
    ],
  },
];

export default function HelpScreen({ onBack }) {
  return (
    <main className="screen share">
      <div className="reply__top">
        <button type="button" className="icon-button" aria-label="Back" onClick={onBack}>
          <BackIcon />
        </button>
      </div>
      <h1 className="share__title">How to find someone to talk to</h1>
      <p className="share__intro">These open outside this app. Nothing you've said here is shared with them.</p>
      {PLACES.map((place) => (
        <section key={place.country} className="card" aria-label={place.country}>
          <h2 className="eyebrow">{place.country}</h2>
          {place.links.map((link) => (
            <div key={link.href} className="help__place">
              <a href={link.href} target="_blank" rel="noopener noreferrer">{link.name}</a>
              <p>{link.about}</p>
            </div>
          ))}
        </section>
      ))}
    </main>
  );
}
