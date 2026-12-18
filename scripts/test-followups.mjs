// Check ins, phone side: which step is followed up, what the notification says, and what is never said.
import assert from 'node:assert/strict';
import { checkInText, localDay, missedFollowUp, pickFollowUp, startFrom, timeLabel } from '../src/checkins.js';

const now = new Date(2026, 11, 18, 20, 0); // 18 December, 8 pm
const at = (daysAgo, hour) => new Date(2026, 11, 18 - daysAgo, hour).toISOString();
const entry = (id, daysAgo, hour, more = {}) => ({ id, createdAt: at(daysAgo, hour), tinyStep: 'Call the bank tomorrow', stepStatus: null, ...more });
const TOMORROW = { followUpOn: '2026-12-18' };
const picked = (list, when = now) => pickFollowUp(list, when)?.id ?? null;

const tests = {
  'a step from the last 24 hours is followed up, an older one is not': () => {
    assert.equal(picked([entry(1, 1, 21)]), 1);
    assert.equal(picked([entry(1, 1, 12)]), null);
  },
  '"Check on me tomorrow" lasts all of tomorrow, and only tomorrow': () => {
    assert.equal(picked([entry(1, 1, 12, TOMORROW)]), 1);
    assert.equal(picked([entry(1, 1, 12, TOMORROW)], new Date(2026, 11, 18, 23, 45)), 1);
    assert.equal(picked([entry(1, 1, 12, TOMORROW)], new Date(2026, 11, 19, 8)), null);
    assert.equal(picked([entry(1, 1, 12, TOMORROW), entry(2, 1, 21)]), 1, 'the one she asked about comes first');
  },
  'never a step she answered, a kept entry, or an entry without a step': () => {
    for (const stepStatus of ['done', 'not_today', 'not_yet']) assert.equal(picked([entry(1, 1, 21, { stepStatus, ...TOMORROW })]), null);
    assert.equal(picked([entry(1, 1, 21, { pending: true })]), null);
    assert.equal(picked([entry(1, 1, 21, { tinyStep: null })]), null);
  },
  'her step stays private unless she turned it on': () => {
    assert.equal(checkInText({ step: 'Call the clinic tomorrow', now }), 'A small follow up on yesterday, if you want it.');
    assert.equal(checkInText({ step: 'Call the clinic tomorrow', showStep: true, now }), "You said you'd call the clinic. How did it go?");
    assert.equal(checkInText({ step: 'Email landlord tonight.', showStep: true, now }), "You said you'd email landlord. How did it go?");
  },
  'the two quiet lines take turns': () => {
    const days = [0, 1, 2, 3].map((d) => checkInText({ now: new Date(2026, 11, 18 + d, 20) }));
    assert.equal(new Set(days).size, 2);
    assert.equal(days[0], days[2]);
    assert.equal(days[1], days[3]);
  },
  'no guilt, counts or urgency in anything a check in can say': () => {
    const said = [0, 1].map((d) => checkInText({ now: new Date(2026, 11, 18 + d) })).concat(checkInText({ step: 'x y', now }), checkInText({ step: 'Call Mum', showStep: true, now }));
    for (const s of said) assert.doesNotMatch(s, /haven't|\d|streak|miss|\bdays?\b|remember|don't forget|now|hurry|still|waiting|!/i, s);
  },
  'wrote today: the follow up is shown in the app instead, once': () => {
    const list = [entry(1, 1, 12, TOMORROW), entry(2, 0, 10, { tinyStep: null })];
    assert.equal(missedFollowUp(list, { now })?.id, 1);
    assert.equal(missedFollowUp([{ ...list[0], followUpShown: true }, list[1]], { now }), null, 'only once');
    assert.equal(missedFollowUp([list[0]], { now }), null, "hasn't written: the check in will ask");
    assert.equal(missedFollowUp(list, { now, lastCheckIn: '2026-12-18' }), null, 'a check in already came');
    assert.equal(missedFollowUp(list, { now, quietUntil: '2026-12-19' }), null, 'a quiet day');
    assert.equal(missedFollowUp([entry(3, 0, 10)], { now }), null, "not today's own step");
  },
  'turning on: starts today, tomorrow if she wrote or had one, later on a quiet day': () => {
    assert.equal(startFrom([entry(1, 1, 21)], { now }), null);
    assert.equal(startFrom([entry(1, 0, 9)], { now }), '2026-12-19');
    assert.equal(startFrom([{ ...entry(1, 0, 9), pending: true }], { now }), '2026-12-19');
    assert.equal(startFrom([], { now, lastCheckIn: '2026-12-18' }), '2026-12-19');
    assert.equal(startFrom([entry(1, 0, 9)], { now, quietUntil: '2026-12-20' }), '2026-12-20');
    assert.equal(startFrom([], { now, quietUntil: '2026-12-18' }), null);
  },
  'dates and times': () => {
    assert.equal(localDay(new Date(2026, 11, 31, 23, 59), 1), '2027-01-01');
    assert.deepEqual([0, 720, 1200, 1215, 555].map(timeLabel), ['12 am', '12 pm', '8 pm', '8:15 pm', '9:15 am']);
  },
};

let failed = 0;
for (const [name, test] of Object.entries(tests)) {
  try {
    test();
    console.log(`ok    ${name}`);
  } catch (err) {
    failed++;
    console.log(`FAIL  ${name}\n      ${err.message}`);
  }
}
process.exit(failed ? 1 : 0);
