// Used on the install screen, and where check ins need the Home Screen app.
export default function InstallSteps() {
  return (
    <>
      <h2 className="eyebrow">iPhone</h2>
      <p className="intro__text">Tap the Share button, then Add to Home Screen. Then open me from your Home Screen.</p>
      <h2 className="eyebrow install__second">Android</h2>
      <p className="intro__text">
        Tap the menu (three dots), then Install app or Add to Home screen. Then open me from your Home Screen.
      </p>
    </>
  );
}
