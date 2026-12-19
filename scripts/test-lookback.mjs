// Checks every number on the share page against tests/lookback_entries.json. No network calls.
// Expected values are written out by hand from the fixture, not computed with the app's code.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { lookBack, sentences, summaryText } from '../src/lookback.js';
import { shouldNudge } from '../src/receipts.js';

const now = new Date(2026, 11, 17, 20, 0);
const at = (daysAgo, hour = 9) => new Date(2026, 11, 17 - daysAgo, hour).toISOString();
const fixture = JSON.parse(readFileSync(new URL('../tests/lookback_entries.json', import.meta.url), 'utf8')).map((e, i) => ({ ...e, id: i + 1, createdAt: at(e.daysAgo) }));
const make = (list) => list.map(([daysAgo, themes = [], lighter = null]) => ({ createdAt: at(daysAgo), transcript: 'A quiet day.', themes, lighter }));

const page = lookBack(fixture, now);
assert.equal(page.range, '4 December to 17 December 2026');
assert.deepEqual(page.themes.map((t) => [t.label, t.count]), [['Work and job search', 7], ['Sleep', 4], ['Family expectations', 3]]);
assert.equal(page.lighter, 'You tapped Lighter or A bit after 8 of 10 entries.');
// Three entries have a 5 word sentence; newest first. Hidden ones disappear and are not replaced.
const quotes = (p) => p.quotes.map((q) => q.text);
assert.deepEqual(quotes(page), ['Still waiting to hear back.', 'Interview got moved to Friday.', "I didn't have an answer."]);
for (const q of page.quotes) assert.ok(fixture.find((e) => e.id === q.entryId).transcript.includes(q.text), 'word for word');
const hid = lookBack(fixture.map((e) => (e.transcript.startsWith('Interview got') ? { ...e, hiddenQuotes: ['Interview got moved to Friday.'] } : e)), now);
assert.deepEqual(quotes(hid), ['Still waiting to hear back.', "I didn't have an answer."]);
assert.ok(!summaryText(hid).includes('moved to Friday'));

// Sentences: never cut at "Dr.", and an unfinished one is not a quote.
assert.deepEqual(sentences('I went to see Dr. Rao at 3.30 today. She was kind! and then I'), ['I went to see Dr. Rao at 3.30 today.', 'She was kind!']);
// Questions, condition names, crisis words, and sentences under 5 or over 20 words are never quoted.
const say = (text) => quotes(lookBack([0, 1, 2, 3, 4].map((d) => ({ id: d, createdAt: at(d), themes: ['sleep'], lighter: null, transcript: text })), now));
assert.equal(say('I was awake again all night.').length, 3);
for (const bad of ['Why can I never sleep well?', 'My anxiety was bad all day.', 'The doctor said depression runs in families.', 'I want to end my life tonight.', 'So very tired.', `${'word '.repeat(21)}end.`]) assert.deepEqual(say(bad), [], bad);
assert.deepEqual(quotes(lookBack([{ ...fixture[0], createdAt: at(0), themes: ['sleep'], transcript: 'I was awake again all night.' }, ...make([[0, ['sleep']], [1], [2], [3]])], now)), [], 'one quote alone is not shown');

// Kept entries have not been checked, so they never count.
assert.equal(lookBack(make([[0], [1], [2], [3], [4]]).map((e, i) => (i ? e : { ...e, pending: true })), now), null);

// Moods: 3 anxious (8, 6 and 0 days ago), 2 low or sad, 1 happy. The 2 angry ones are too old.
assert.deepEqual(page.moods.map((m) => [m.label, m.count]), [['Anxious', 3], ['Low or sad', 2], ['Happy', 1]]);
assert.match(summaryText(page), /Moods I confirmed\n- Anxious, 3 times\n- Low or sad, 2 times\n- Happy, 1 time\n/);
const withMoods = (list) => lookBack(make([[0], [1], [2], [3], [4]]).map((e, i) => ({ ...e, ...(list[i] ? { mood: list[i] } : {}) })), now);
assert.deepEqual(withMoods(['happy', 'happy']).moods, [], 'hidden below 3');
assert.doesNotMatch(summaryText(withMoods(['happy', 'happy'])), /mood/i);
assert.equal(withMoods(['happy', 'happy', 'mixed']).moods.length, 2);
assert.deepEqual(withMoods(['happy', 'happy', 'depressed']).moods, [], 'only moods from the list');

// Not enough yet: too few entries, or too few days.
assert.equal(lookBack([], now), null);
assert.equal(lookBack(make([[0], [1], [2]]), now), null);
assert.equal(lookBack(make([[0], [0], [1], [1], [1]]), now), null);
assert.notEqual(lookBack(make([[0], [0], [1], [1], [2]]), now), null);
assert.equal(lookBack(make([[0], [1], [2], [3], [14]]), now), null, 'day 14 is outside the window');
assert.notEqual(lookBack(make([[0], [1], [2], [3], [13]]), now), null, 'day 13 is inside the window');

// Never zeros: single themes, "other", and all-No answers are hidden.
const quiet = lookBack(make([[0, ['money'], 'no'], [1, ['other'], 'no'], [2, ['other'], 'no'], [3, [], 'no'], [4, [], 'no']]), now);
assert.deepEqual(quiet.themes, []);
assert.equal(quiet.lighter, null);
assert.equal(lookBack(make([[0, [], 'lighter'], [1, [], 'lighter'], [2, [], 'lighter'], [3, [], 'lighter'], [4]]), now).lighter, null, 'only 4 answers');
// Entries saved before themes existed count as entries, but add no theme.
assert.deepEqual(lookBack([{ createdAt: at(0), transcript: 'Old.' }, ...make([[1], [2], [3], [4]])], now).themes, []);

// Weekly line.
const nudge = (o) => shouldNudge({ entryCount: 5, nudgedAt: null, now, ...o });
assert.equal(nudge({}), true);
assert.equal(nudge({ entryCount: 2 }), false);
assert.equal(nudge({ nudgedAt: at(1) }), false);
assert.equal(nudge({ nudgedAt: at(6) }), false);
assert.equal(nudge({ nudgedAt: at(7) }), true);

// No condition names in the copied summary.
const summary = summaryText(page);
assert.doesNotMatch(summary, /diagnos|disorder|depress|anxiety|symptom|insomnia|burnout|trauma|ptsd|ocd|adhd|bipolar|panic/i);
console.log(`All look back checks passed.\n\n--- copied summary ---\n${summary}`);
