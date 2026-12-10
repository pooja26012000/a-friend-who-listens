// Small text helpers for the screens.

const DAYS = ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'];

// "Tuesday evening", based on her phone's local time.
export function greeting(date = new Date()) {
  const h = date.getHours();
  const part = h >= 5 && h < 12 ? 'morning' : h >= 12 && h < 17 ? 'afternoon' : h >= 17 && h < 21 ? 'evening' : 'night';
  return `${DAYS[date.getDay()]} ${part}`;
}

// 72 -> "1 min 12 s", 42 -> "42 s", 120 -> "2 min"
export function spokenLength(totalSeconds) {
  const s = Math.max(1, Math.round(totalSeconds));
  const min = Math.floor(s / 60);
  const sec = s % 60;
  if (min === 0) return `${sec} s`;
  return sec === 0 ? `${min} min` : `${min} min ${sec} s`;
}

// 72 -> "1:12" for the live recording timer
export function clock(totalSeconds) {
  const s = Math.floor(totalSeconds);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

// Invite codes: upper case, no spaces. Must match the Worker's normaliseCode.
export function normaliseCode(code) {
  return String(code || '').toUpperCase().replace(/\s+/g, '');
}
