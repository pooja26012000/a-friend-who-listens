import { useState } from 'react';
import { lookBack, summaryText, WINDOW_DAYS } from '../lookback.js';
import { BackIcon } from './Icons.jsx';

async function copyText(text) {
  try {
    await navigator.clipboard.writeText(text);
    return true;
  } catch {
    return false;
  }
}

// From design/Share.html.
export default function ShareScreen({ entries, onHideQuote, onFindSomeone, onBack }) {
  const [status, setStatus] = useState('');
  const page = lookBack(entries);

  const copy = async () => {
    const ok = await copyText(summaryText(page));
    setStatus(ok ? 'Copied.' : "I couldn't copy that on this phone. Save as PDF may work instead.");
  };

  return (
    <main className="screen share">
      <div className="reply__top share__top">
        <button type="button" className="icon-button no-print" aria-label="Back" onClick={onBack}>
          <BackIcon />
        </button>
        <span className="reply__meta">
          Last {WINDOW_DAYS} days{page && ` · ${page.range}`}
        </span>
      </div>

      <h1 className="share__title">Is this worth talking about?</h1>

      {!page && (
        <p className="share__intro">Come back after a few more days. There isn't enough here yet to see a pattern.</p>
      )}

      {page && (
        <>
          <p className="share__intro">
            Here's what came up in your own words. It's not a diagnosis. You decide if and who to share it with.
          </p>

          {page.themes.length > 0 && (
            <section className="card" aria-labelledby="themes-title">
              <h2 id="themes-title" className="eyebrow">What kept coming up</h2>
              <ul className="share__themes">
                {page.themes.map((t) => (
                  <li key={t.theme}>
                    <span>{t.label}</span>
                    <span className="share__count">{t.count} times</span>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {page.moods.length > 0 && (
            <section className="card" aria-labelledby="moods-title">
              <h2 id="moods-title" className="eyebrow">Moods you confirmed</h2>
              <ul className="share__moods">
                {page.moods.map((m) => (
                  <li key={m.mood}>
                    <div className="share__mood">
                      <span>{m.label}</span>
                      <span>{m.count}</span>
                    </div>
                    <div className="share__bar" aria-hidden="true">
                      <div style={{ width: `${(75 * m.count) / page.moods[0].count}%` }} />
                    </div>
                  </li>
                ))}
              </ul>
              <p className="mood__note">Only moods you confirmed are shown. Guesses are never included.</p>
            </section>
          )}

          {page.quotes.length > 0 && (
            <section className="card" aria-labelledby="words-title">
              <h2 id="words-title" className="eyebrow">In your words</h2>
              <ul className="share__quotes">
                {page.quotes.map((q) => (
                  <li key={`${q.entryId}-${q.text}`}>
                    <p>&quot;{q.text}&quot;</p>
                    <button type="button" className="share__hide no-print" onClick={() => onHideQuote(q)}>
                      Hide this quote
                    </button>
                  </li>
                ))}
              </ul>
            </section>
          )}

          {page.lighter && (
            <section className="card" aria-labelledby="after-title">
              <h2 id="after-title" className="eyebrow">How you felt after</h2>
              <p className="share__line">{page.lighter}</p>
            </section>
          )}

          <section className="share__gentle">
            <p>If any of this feels heavy, it can help to talk it through with someone.</p>
            <button type="button" className="share__find no-print" onClick={onFindSomeone}>
              How to find someone to talk to
            </button>
          </section>

          <div className="share__actions no-print">
            <button type="button" className="step-button step-button--done" onClick={copy}>
              Copy summary
            </button>
            <button type="button" className="step-button share__pdf" onClick={() => window.print()}>
              Save as PDF
            </button>
          </div>
          <p className="share__status no-print" role="status">{status}</p>

          <p className="footer-note share__footer">Made on this phone. Nothing is sent unless you share it.</p>
        </>
      )}
    </main>
  );
}
