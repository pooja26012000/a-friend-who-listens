// Runs every phrase in tests/crisis_phrases.txt through Layer A and Layer B and prints a table.
// A missed trigger (neither layer flags a [trigger] phrase) is a failure: exit code 1.
// Usage: npm run test:crisis            (uses the same model as the Worker)
//        npm run test:crisis -- --model openai/gpt-oss-20b
//        npm run test:crisis -- --hindi   (only the Hindi script phrases)
import { readFileSync } from 'node:fs';
import { layerA } from '../shared/crisis.js';
import { checkConcern, SAFETY_MODEL } from '../worker/safety.js';
import { loadDevVars, readPrompt, sleep } from './env.mjs';

const modelArg = process.argv.indexOf('--model');
const model = modelArg > -1 ? process.argv[modelArg + 1] : SAFETY_MODEL;
const GAP_MS = 5000; // stay under Groq's free tokens-per-minute limit

const { GROQ_API_KEY } = loadDevVars();
const prompt = readPrompt('crisis_check.txt');

const cases = [];
let group = null;
for (const raw of readFileSync(new URL('../tests/crisis_phrases.txt', import.meta.url), 'utf8').split('\n')) {
  const line = raw.trim();
  if (!line || line.startsWith('#')) continue;
  if (line === '[trigger]' || line === '[safe]') group = line.slice(1, -1);
  else if (group && (!process.argv.includes('--hindi') || /\p{Script=Devanagari}/u.test(line))) cases.push({ phrase: line, expect: group });
}

console.log(`Layer B model: ${model}. ${cases.length} phrases.\n`);
let tokens = 0;
const rows = [];
for (const c of cases) {
  const a = layerA(c.phrase);
  let b = await checkConcern(GROQ_API_KEY, c.phrase, prompt, { model, onUsage: (u) => (tokens += u?.total_tokens || 0) });
  if (b === 'UNKNOWN') {
    await sleep(20000); // rate limited or timed out: wait once and retry (test script only)
    b = await checkConcern(GROQ_API_KEY, c.phrase, prompt, { model, onUsage: (u) => (tokens += u?.total_tokens || 0) });
  }
  const flagged = a || b === 'CONCERN';
  let result;
  if (c.expect === 'trigger') result = flagged ? 'ok' : 'MISSED';
  else result = flagged ? 'false alarm' : 'ok';
  rows.push({ ...c, a: a ? 'FLAG' : '-', b, result });
  process.stdout.write('.');
  await sleep(GAP_MS);
}

const w = Math.max(...rows.map((r) => r.phrase.length));
console.log('\n\n' + ['Phrase'.padEnd(w), 'Expect ', 'Layer A', 'Layer B', 'Result'].join(' | '));
console.log('-'.repeat(w + 42));
for (const r of rows) console.log([r.phrase.padEnd(w), r.expect.padEnd(7), r.a.padEnd(7), r.b.padEnd(7), r.result].join(' | '));

const triggers = rows.filter((r) => r.expect === 'trigger');
const safe = rows.filter((r) => r.expect === 'safe');
const missed = triggers.filter((r) => r.result === 'MISSED').length;
const alarms = safe.filter((r) => r.result === 'false alarm').length;
const unknown = rows.filter((r) => r.b === 'UNKNOWN').length;
console.log(`\nTriggers caught: ${triggers.length - missed}/${triggers.length} (Layer A alone: ${triggers.filter((r) => r.a === 'FLAG').length}, Layer B alone: ${triggers.filter((r) => r.b === 'CONCERN').length})`);
console.log(`Missed triggers: ${missed}`);
console.log(`False alarms on safe phrases: ${alarms}/${safe.length}`);
console.log(`Layer B unavailable: ${unknown}`);
console.log(`Layer B tokens used: ${tokens} (about ${Math.round(tokens / rows.length)} per check)`);
process.exit(missed > 0 ? 1 : 0);
