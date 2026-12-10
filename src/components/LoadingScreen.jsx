// Calm waiting state: a slow breathing circle, no spinner.
export default function LoadingScreen({ note }) {
  return (
    <main className="screen loading" aria-busy="true">
      <div className="loading__orb" aria-hidden="true" />
      <div role="status">
        <p className="loading__title">Taking that in...</p>
        <p className="loading__sub">{note || 'This takes a few seconds.'}</p>
      </div>
    </main>
  );
}
