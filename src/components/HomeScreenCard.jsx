// One-time card after her second entry, only when the app isn't already on the Home Screen.
export default function HomeScreenCard({ onClose }) {
  return (
    <section className="card home-card" aria-labelledby="home-title">
      <h2 id="home-title" className="lighter__title">Add me to your Home Screen so your notes stay safe on this phone.</h2>
      <ul className="home-card__steps">
        <li>
          <strong>iPhone:</strong> tap the Share button, then Add to Home Screen.
        </li>
        <li>
          <strong>Android:</strong> tap the menu (three dots), then Add to Home screen or Install app.
        </li>
      </ul>
      <p className="home-card__note">
        Notes you've already saved stay here in the browser. The Home Screen app starts with a fresh page.
      </p>
      <button type="button" className="secondary-button home-card__button" onClick={onClose}>
        Not now
      </button>
    </section>
  );
}
