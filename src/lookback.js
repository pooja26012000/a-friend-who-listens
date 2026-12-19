// "Is this worth talking about?": everything on the share page, counted on this phone from her
// saved entries. Plain code, never AI. Sections without enough behind them return null and are
// hidden, so a zero is never shown.

import { layerA } from '../shared/crisis.js';
import { MOODS, isMood } from '../shared/moods.js';
import { THEMES } from '../shared/themes.js';
import { daysBetween } from './receipts.js';

export const WINDOW_DAYS = 14;
const MIN_ENTRIES = 5;
const MIN_DAYS = 3;
const MIN_THEME_COUNT = 2;
const MAX_THEMES_SHOWN = 3;
const MIN_LIGHTER_ANSWERS = 5;
const MIN_MOODS = 3;
const MIN_QUOTES = 2;
const MAX_QUOTES = 3;
const MIN_QUOTE_WORDS = 5;
const MAX_QUOTE_WORDS = 20;

// A sentence naming a condition is never quoted, so none can appear on the page or in the summary.
const CONDITION =
  /\b(diagnos\w*|disorders?|symptoms?|syndrome|depress\w*|anxiety|panic attacks?|bipolar|schizo\w*|psycho\w*|ptsd|trauma\w*|ocd|adhd|autis\w*|anorexi\w*|bulimi\w*|insomnia\w*|burn ?out|addict\w*|dementia|alzheimer\w*|cancer|diabet\w*|thyroid|pcos|pcod|endometriosis|migraines?|epilep\w*|stroke)\b/i;
const ABBREVIATION = /\b(dr|mr|mrs|ms|prof|st|vs|etc|e\.g|i\.e|a\.m|p\.m)\.$/i;

const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

// Today plus the 13 calendar days before it, in her local time.
export function entriesInWindow(entries, now = new Date()) {
  return entries.filter((e) => {
    if (e.pending) return false; // kept without a reply: not checked yet
    const ago = daysBetween(new Date(e.createdAt), now);
    return ago >= 0 && ago < WINDOW_DAYS;
  });
}

function dateRange(now) {
  const start = new Date(now);
  start.setDate(start.getDate() - (WINDOW_DAYS - 1));
  const label = (d) => `${d.getDate()} ${MONTHS[d.getMonth()]}`;
  return start.getFullYear() === now.getFullYear()
    ? `${label(start)} to ${label(now)} ${now.getFullYear()}`
    : `${label(start)} ${start.getFullYear()} to ${label(now)} ${now.getFullYear()}`;
}

// Top themes, each counted once per entry. "Other" is left out: it says nothing about a pattern.
// Ties go to the theme that came up most recently.
function topThemes(recent) {
  const counts = new Map();
  for (const e of recent) {
    for (const theme of new Set(e.themes || [])) {
      if (!Object.hasOwn(THEMES, theme) || theme === 'other') continue;
      const seen = counts.get(theme) || { count: 0, last: '' };
      counts.set(theme, { count: seen.count + 1, last: e.createdAt > seen.last ? e.createdAt : seen.last });
    }
  }
  return [...counts]
    .filter(([, c]) => c.count >= MIN_THEME_COUNT)
    .sort(([, a], [, b]) => b.count - a.count || b.last.localeCompare(a.last))
    .slice(0, MAX_THEMES_SHOWN)
    .map(([theme, c]) => ({ theme, label: THEMES[theme], count: c.count }));
}

// Complete sentences, exactly as she said them. A sentence must end in . ! ? or an ellipsis.
export function sentences(text) {
  const out = [];
  let start = 0;
  for (const m of text.matchAll(/[.!?\u2026\u0964]+["'\u201d\u2019]?(?=\s|$)|\n+/g)) {
    const end = m.index + m[0].length;
    const part = text.slice(start, end).trim();
    if (ABBREVIATION.test(part)) continue; // "Dr." is not the end of a sentence
    start = end;
    if (part && !m[0].startsWith('\n')) out.push(part);
  }
  return out;
}

function canQuote(sentence) {
  const count = sentence.split(/\s+/).length;
  if (count < MIN_QUOTE_WORDS || count > MAX_QUOTE_WORDS) return false;
  return !sentence.includes('?') && !CONDITION.test(sentence) && !layerA(sentence);
}

// The shortest usable sentence from each entry that has one of her top themes, shortest first
// (newest first when equal). Quotes she hid stay gone and are not replaced.
function pickQuotes(recent, themes) {
  const top = new Set(themes.map((t) => t.theme));
  const length = (s) => s.split(/\s+/).length;
  const picked = recent
    .filter((e) => (e.themes || []).some((t) => top.has(t)))
    .map((e) => ({ entry: e, text: sentences(e.transcript).filter(canQuote).sort((a, b) => length(a) - length(b))[0] }))
    .filter((q) => q.text)
    .sort((a, b) => length(a.text) - length(b.text) || b.entry.createdAt.localeCompare(a.entry.createdAt))
    .slice(0, MAX_QUOTES);
  if (picked.length < MIN_QUOTES) return [];
  return picked
    .filter((q) => !(q.entry.hiddenQuotes || []).includes(q.text))
    .map((q) => ({ entryId: q.entry.id, text: q.text }));
}

// Only moods she confirmed. Guesses are never saved, so they can't be counted. Most often first.
function confirmedMoods(recent) {
  const confirmed = recent.map((e) => e.mood).filter(isMood);
  if (confirmed.length < MIN_MOODS) return [];
  return Object.keys(MOODS)
    .map((mood) => ({ mood, label: MOODS[mood], count: confirmed.filter((m) => m === mood).length }))
    .filter((m) => m.count > 0)
    .sort((a, b) => b.count - a.count);
}

// Counted out of the entries where she answered, so unanswered ones never look like a "No".
function lighterLine(recent) {
  const answered = recent.filter((e) => e.lighter);
  const lighter = answered.filter((e) => e.lighter === 'lighter' || e.lighter === 'a_bit').length;
  if (answered.length < MIN_LIGHTER_ANSWERS || lighter === 0) return null;
  return `You tapped Lighter or A bit after ${lighter} of ${answered.length} entries.`;
}

// Returns null when there isn't enough yet to see a pattern.
export function lookBack(entries, now = new Date()) {
  const recent = entriesInWindow(entries, now);
  const days = new Set(recent.map((e) => new Date(e.createdAt).toDateString()));
  if (recent.length < MIN_ENTRIES || days.size < MIN_DAYS) return null;
  const themes = topThemes(recent);
  return { range: dateRange(now), themes, moods: confirmedMoods(recent), quotes: pickQuotes(recent, themes), lighter: lighterLine(recent) };
}

// Plain text for "Copy summary". Same facts as the page, and no condition names.
export function summaryText(page) {
  const lines = ['Is this worth talking about?', page.range, "Here's what came up in my own words."];
  if (page.themes.length) {
    lines.push('', 'What kept coming up');
    for (const t of page.themes) lines.push(`- ${t.label}, ${t.count} times`);
  }
  if (page.moods.length) {
    lines.push('', 'Moods I confirmed');
    for (const m of page.moods) lines.push(`- ${m.label}, ${m.count} ${m.count === 1 ? 'time' : 'times'}`);
  }
  if (page.quotes.length) lines.push('', 'In my words', ...page.quotes.map((q) => `"${q.text}"`));
  if (page.lighter) lines.push('', 'How I felt after', page.lighter.replace('You tapped', 'I tapped'));
  return lines.join('\n');
}
