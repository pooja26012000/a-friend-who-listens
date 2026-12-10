// Runs tests/silence_cases.json through the Worker's silence rules. No network calls.
import { readFileSync } from 'node:fs';
import { isSilentTranscript } from '../worker/silence.js';

const cases = JSON.parse(readFileSync(new URL('../tests/silence_cases.json', import.meta.url), 'utf8'));
let failed = 0;
for (const c of cases) {
  const got = isSilentTranscript(c.transcript, c.seconds) ? 'silence' : 'reply';
  const ok = got === c.expect;
  if (!ok) failed++;
  console.log(`${ok ? 'ok  ' : 'FAIL'}  ${JSON.stringify(c.transcript).padEnd(62)} ${String(c.seconds + 's').padEnd(4)} ${got.padEnd(8)}${c.note ? ' ' + c.note : ''}`);
}
console.log(failed ? `\n${failed} of ${cases.length} failed` : `\nAll ${cases.length} passed`);
process.exit(failed ? 1 : 0);
