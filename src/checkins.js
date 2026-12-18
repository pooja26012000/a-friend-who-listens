// What a check in says, and which step it follows up. Plain code, never AI, all on her phone.
// Used by the app and by the service worker (sw.js) that writes the notification.

import { asClause } from './receipts.js';

export const DEFAULT_MINUTE = 20 * 60; // 8 pm
const DAY_MS = 86400000;
const QUIET_LINES = ['A quiet minute, if you want it.', "I'm here if there's something on your mind."];

// Her local date, e.g. 2026-12-18, optionally some days later.
export function localDay(date = new Date(), plus = 0) {
  const d = new Date(date.getFullYear(), date.getMonth(), date.getDate() + plus, 12);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
}

const dayOf = (entry) => localDay(new Date(entry.createdAt));

// The step to ask about, or null. Only steps she hasn't answered: never one marked Done, Not today or
// Not yet. One she asked to be checked on counts for all of that day, any other for 24 hours.
export function pickFollowUp(entries, now = new Date()) {
  const open = entries.filter((e) => !e.pending && e.tinyStep && !e.stepStatus);
  const asked = open.filter((e) => e.followUpOn === localDay(now));
  const recent = open.filter((e) => {
    const age = now - new Date(e.createdAt);
    return !e.followUpOn && age >= 0 && age < DAY_MS;
  });
  return asked.at(-1) || recent.at(-1) || null;
}

// She already wrote today, so today's check in was skipped. The step it would have asked about is
// shown in the app instead, once. Not if a check in did arrive, and not on a quiet day.
export function missedFollowUp(entries, { now = new Date(), lastCheckIn = null, quietUntil = null } = {}) {
  const today = localDay(now);
  if (lastCheckIn === today || (quietUntil && quietUntil > today)) return null;
  if (!entries.some((e) => dayOf(e) === today)) return null;
  const step = pickFollowUp(entries.filter((e) => dayOf(e) < today), now);
  return step && !step.followUpShown ? step : null;
}

export const followUpText = (step) => `You said you'd ${asClause(step)}. How did it go?`;

// The notification. Her step appears only if she turned that on: lock screens can be read by others.
export function checkInText({ step = null, showStep = false, now = new Date() }) {
  if (step) return showStep ? followUpText(step) : 'A small follow up on yesterday, if you want it.';
  const day = Math.floor(Date.UTC(now.getFullYear(), now.getMonth(), now.getDate()) / DAY_MS);
  return QUIET_LINES[day % QUIET_LINES.length];
}

// The first date a check in may come, when she turns them on. Only a date leaves the phone.
export function startFrom(entries, { now = new Date(), lastCheckIn = null, quietUntil = null } = {}) {
  const today = localDay(now);
  const had = lastCheckIn === today || entries.some((e) => dayOf(e) === today);
  const dates = [had ? localDay(now, 1) : '', quietUntil && quietUntil > today ? quietUntil : ''].sort();
  return dates.at(-1) || null;
}

export function timeLabel(minute) {
  const h = Math.floor(minute / 60);
  const m = String(minute % 60).padStart(2, '0');
  return `${h % 12 || 12}${m === '00' ? '' : `:${m}`} ${h < 12 ? 'am' : 'pm'}`;
}
