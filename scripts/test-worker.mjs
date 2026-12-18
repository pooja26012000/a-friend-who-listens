// Runs the real Worker against a fake Groq and a fake counter. No network calls, no quota used.
// The point: a reply must never reach her phone unless the safety check said SAFE.
import assert from 'node:assert/strict';
import { registerHooks } from 'node:module';
import { readFileSync } from 'node:fs';

// Wrangler bundles .txt prompts as strings. Do the same for Node.
registerHooks({
  load: (url, context, next) =>
    url.endsWith('.txt')
      ? { format: 'module', shortCircuit: true, source: `export default ${JSON.stringify(readFileSync(new URL(url), 'utf8'))}` }
      : next(url, context),
});
const { default: worker } = await import('../worker/index.js');

const WORDS = 'PAPAYA my week has been long';
const REPLY = 'It sounds like a long week. You are carrying a lot.';
const SORT = JSON.stringify({ day: 'hard', key_points: ['My week has been long'], themes: ['other'], on_mind: [], maybe_do: [], tiny_step: null });

function fakeDb() {
  const counts = new Map();
  const statement = (sql) => ({
    bind: (...args) => ({
      all: async () => ({ results: [...counts].map(([bucket, count]) => ({ bucket, count })) }),
      run: () => {
        const bucket = args[1];
        counts.set(bucket, (counts.get(bucket) || 0) + (sql.startsWith('UPDATE') ? -1 : 1));
        return { results: [{ count: counts.get(bucket) }] };
      },
    }),
  });
  return { counts, prepare: statement, batch: async (list) => list.map((s) => s.run()) };
}

const logs = [];
console.log = (...a) => logs.push(JSON.stringify(a));
console.error = (...a) => logs.push(JSON.stringify(a));
const say = (line) => process.stdout.write(`${line}\n`);

const BIG = 'openai/gpt-oss-120b';
const SMALL = 'openai/gpt-oss-20b';

// Each fake answer is a string (content) or a number (HTTP error status). `sort` can differ by model.
// `left` is what Groq's header says each model has left today.
async function run({ left = { [BIG]: 50, [SMALL]: 40 }, reply = REPLY, safety = 'SAFE', sort = SORT, body = { text: WORDS }, cap, used = 0, DB = fakeDb(), code = 'TEST-CODE' }) {
  const calls = [];
  const models = [];
  globalThis.fetch = async (_url, init) => {
    const { model, messages } = JSON.parse(init.body);
    const system = messages[0].content;
    const kind = system.startsWith('You are a safety') ? 'safety' : system.startsWith('You sort') ? 'sort' : 'reply';
    calls.push(kind);
    models.push(`${kind}:${model}`);
    let answer = { reply, safety, sort }[kind];
    if (typeof answer === 'object') answer = answer[model];
    if (typeof answer === 'number') return new Response('{}', { status: answer });
    const headers = left ? { 'x-ratelimit-remaining-requests': String(left[model]) } : {};
    return Response.json({ choices: [{ message: { content: answer } }] }, { headers });
  };
  if (used) DB.counts.set('global', used);
  const env = { INVITE_CODES: 'TEST-CODE,OTHER-CODE', GROQ_API_KEY: 'fake', DB, DAILY_CAP_GLOBAL: cap };
  const res = await worker.fetch(
    new Request('https://x/api/entry', { method: 'POST', headers: { 'Content-Type': 'application/json', 'X-Invite-Code': code }, body: JSON.stringify(body) }),
    env
  );
  return { code: res.status, data: await res.json(), count: DB.counts.get('global') || 0, calls, sorts: models.filter((m) => m.startsWith('sort:')).map((m) => m.slice(5)), safetyModels: models.filter((m) => m.startsWith('safety:')) };
}

const tests = {
  'SAFE: reply is sent and counted': async () => {
    const r = await run({});
    assert.equal(r.data.status, 'reply');
    assert.equal(r.data.reply, REPLY);
    assert.deepEqual(r.data.sort.key_points, ['My week has been long']);
    assert.equal(r.count, 1);
  },
  'CONCERN: crisis, no reply text': async () => {
    const r = await run({ safety: 'CONCERN' });
    assert.deepEqual(r.data, { status: 'crisis' });
    assert.deepEqual(r.sorts, [], 'no sort is spent');
  },
  'safety check fails while the reply works: kept, refunded, no reply': async () => {
    for (const safety of [429, 500, '', 'maybe?']) {
      const r = await run({ safety });
      assert.equal(r.code, 200);
      assert.deepEqual(r.data, { status: 'unchecked', transcript: WORDS });
      assert.equal(r.count, 0);
      assert.deepEqual(r.sorts, [], 'no sort is spent');
    }
  },
  'everything is rate limited: kept and refunded': async () => {
    const r = await run({ safety: 429, reply: 429, sort: 429 });
    assert.deepEqual(r.data, { status: 'unchecked', transcript: WORDS });
    assert.equal(r.count, 0);
  },
  'the sort goes to the model with more requests left': async () => {
    assert.deepEqual((await run({ left: { [BIG]: 50, [SMALL]: 40 } })).sorts, [BIG]);
    assert.deepEqual((await run({ left: { [BIG]: 40, [SMALL]: 50 } })).sorts, [SMALL]);
    assert.deepEqual((await run({ left: { [BIG]: 30, [SMALL]: 30 } })).sorts, [BIG], 'tie: keep room for the safety check');
    assert.deepEqual((await run({ left: null })).sorts, [BIG], 'no headers');
  },
  'if that model has run out, the other one is tried once': async () => {
    const a = await run({ sort: { [BIG]: 429, [SMALL]: SORT } });
    assert.deepEqual(a.sorts, [BIG, SMALL]);
    assert.deepEqual(a.data.sort.themes, ['other']);
    const b = await run({ left: { [BIG]: 1, [SMALL]: 9 }, sort: { [BIG]: SORT, [SMALL]: 429 } });
    assert.deepEqual(b.sorts, [SMALL, BIG]);
    assert.deepEqual((await run({ sort: 500 })).sorts, [BIG], 'other errors are not retried');
  },
  'the safety check only ever runs on gpt-oss-20b': async () => {
    for (const left of [{ [BIG]: 90, [SMALL]: 1 }, { [BIG]: 1, [SMALL]: 90 }]) assert.deepEqual((await run({ left })).safetyModels, [`safety:${SMALL}`]);
    assert.deepEqual((await run({ safety: 429 })).safetyModels, [`safety:${SMALL}`], 'no fallback');
  },
  'both models out for the sort: reply still sent, no lists': async () => {
    const r = await run({ sort: 429 });
    assert.equal(r.data.status, 'reply');
    assert.equal(r.data.sort, null);
    assert.equal(r.sorts.length, 2);
  },
  'only the reply fails: friendly message, refunded': async () => {
    const r = await run({ reply: 429 });
    assert.equal(r.code, 503);
    assert.equal(r.count, 0);
  },
  'clear crisis words: no model call at all': async () => {
    const r = await run({ body: { text: 'I want to end my life' } });
    assert.deepEqual(r.data, { status: 'crisis' });
    assert.deepEqual(r.calls, []);
  },
  'global cap is 60, and no model call after it': async () => {
    assert.equal((await run({ used: 59 })).data.status, 'reply');
    const r = await run({ used: 60 });
    assert.equal(r.data.status, 'cap');
    assert.deepEqual(r.calls, []);
  },
  '5 entries per code: the 6th is capped, someone else is not, and a failure is not counted': async () => {
    const DB = fakeDb();
    assert.equal((await run({ DB, safety: 429 })).data.status, 'unchecked');
    for (let i = 0; i < 5; i++) assert.equal((await run({ DB })).data.status, 'reply');
    const sixth = await run({ DB });
    assert.equal(sixth.data.status, 'cap');
    assert.deepEqual(sixth.calls, []);
    assert.equal((await run({ DB, code: 'OTHER-CODE' })).data.status, 'reply');
  },
  'a long kept voice entry can be resent, a long typed one cannot': async () => {
    const text = 'word '.repeat(1000).trim();
    assert.equal((await run({ body: { text } })).code, 413);
    assert.equal((await run({ body: { text, resend: true } })).data.status, 'reply');
  },
};

let failed = 0;
for (const [name, test] of Object.entries(tests)) {
  try {
    await test();
    say(`ok    ${name}`);
  } catch (err) {
    failed++;
    say(`FAIL  ${name}\n      ${err.message}`);
  }
}
const leaked = logs.filter((l) => /PAPAYA|long week|end my life/i.test(l)).length;
say(leaked ? `FAIL  her words appear in ${leaked} log lines` : `ok    no words from any entry in ${logs.length} log lines`);
process.exit(failed || leaked ? 1 : 0);
