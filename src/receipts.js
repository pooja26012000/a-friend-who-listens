// Receipts: plain code, never AI, never invented. Every line is counted from her saved entries.
// If there isn't enough history, these return null and nothing is shown. Never a zero, never "you haven't".

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];
const MONTHS = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];

function startOfDay(d) {
  const x = new Date(d);
  x.setHours(0, 0, 0, 0);
  return x;
}

// Whole calendar days from `earlier` to `later`, in her local time.
export function daysBetween(earlier, later) {
  return Math.round((startOfDay(later) - startOfDay(earlier)) / 86400000);
}

// Monday 00:00 of the current week, local time.
function startOfWeek(now) {
  const d = startOfDay(now);
  const back = (d.getDay() + 6) % 7; // Monday = 0
  d.setDate(d.getDate() - back);
  return d;
}

function ordinal(n) {
  const s = n % 100 >= 11 && n % 100 <= 13 ? 'th' : { 1: 'st', 2: 'nd', 3: 'rd' }[n % 10] || 'th';
  return `${n}${s}`;
}

// "Reply to one recruiter" -> "reply to one recruiter" (keeps "I" and names like "Papa").
// Drops a closing "today", "tonight" or "tomorrow": read back a day later it would be wrong.
export function asClause(step) {
  const s = step
    .trim()
    .replace(/[.!]+$/, '')
    .replace(/\s+(today|tonight|tomorrow)( (morning|afternoon|evening|night))?$/i, '');
  if (/^I\b/.test(s) || /^[A-Z]{2}/.test(s)) return s;
  return s.charAt(0).toLowerCase() + s.slice(1);
}

function whenSaid(createdAt, now) {
  const d = new Date(createdAt);
  const ago = daysBetween(d, now);
  if (ago === 0) return 'Earlier today';
  if (ago === 1) return 'Yesterday';
  if (ago < 7) return `On ${DAYS[d.getDay()]}`;
  return `On ${d.getDate()} ${MONTHS[d.getMonth()]}`;
}

function doneSteps(entries) {
  return entries.filter((e) => e.tinyStep && e.stepStatus === 'done' && e.stepDoneAt);
}

const NUDGE_EVERY_DAYS = 7;

// The quiet "someone you'd want to tell this to?" line: at most once every 7 days, and not before
// her 3rd entry. It only appears under a reply, and the Worker only replies when the safety check said SAFE.
export function shouldNudge({ entryCount, nudgedAt, now = new Date() }) {
  if (entryCount < 3) return false;
  if (!nudgedAt) return true;
  return daysBetween(new Date(nudgedAt), now) >= NUDGE_EVERY_DAYS;
}

// Talk screen card: a step she marked Done in the last 3 days (today, yesterday, the day before).
export function talkReceipt(entries, now = new Date()) {
  const recent = doneSteps(entries)
    .filter((e) => {
      const ago = daysBetween(new Date(e.stepDoneAt), now);
      return ago >= 0 && ago <= 2;
    })
    .sort((a, b) => new Date(b.stepDoneAt) - new Date(a.stepDoneAt));
  if (!recent.length) return null;
  const e = recent[0];
  return `${whenSaid(e.createdAt, now)} you said you'd ${asClause(e.tinyStep)}. You did.`;
}

// One line when she taps Done, only once she has at least 3 entries.
// `entries` must already include the step she just marked Done.
export function doneLine(entries, now = new Date()) {
  if (entries.length < 3) return null;
  const weekStart = startOfWeek(now);
  const count = doneSteps(entries).filter((e) => new Date(e.stepDoneAt) >= weekStart).length;
  if (count < 1) return null;
  return `That's the ${ordinal(count)} thing you've finished this week.`;
}
