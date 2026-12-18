// Check ins, server side: the real Worker and real SQL (in memory), with a fake push service and a
// fake Groq. No network calls, no quota used.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { registerHooks } from 'node:module';
import { DatabaseSync } from 'node:sqlite';

registerHooks({
  load: (url, context, next) =>
    url.endsWith('.txt')
      ? { format: 'module', shortCircuit: true, source: `export default ${JSON.stringify(readFileSync(new URL(url), 'utf8'))}` }
      : next(url, context),
});
const { default: worker } = await import('../worker/index.js');
const { runCheckIns, turnOn, sync, stayQuiet } = await import('../worker/checkins.js');

const CODE = 'TEST-CODE';
const APPLE = 'https://web.push.apple.com/abc';
const GOOGLE = 'https://fcm.googleapis.com/fcm/send/abc';
const INDIA = 'Asia/Kolkata';
const pair = await crypto.subtle.generateKey({ name: 'ECDSA', namedCurve: 'P-256' }, true, ['sign', 'verify']);
const keys = {
  VAPID_PUBLIC_KEY: Buffer.from(await crypto.subtle.exportKey('raw', pair.publicKey)).toString('base64url'),
  VAPID_PRIVATE_KEY: (await crypto.subtle.exportKey('jwk', pair.privateKey)).d,
  VAPID_SUBJECT: 'https://example.com',
};

// The small part of Cloudflare's D1 API the Worker uses, on Node's SQLite.
function makeEnv() {
  const db = new DatabaseSync(':memory:');
  for (const f of ['0001_daily_counts.sql', '0002_check_ins.sql']) db.exec(readFileSync(new URL(`../migrations/${f}`, import.meta.url), 'utf8'));
  const exec = (numbered, values) => {
    // D1 accepts ?1, ?2 in any order and more than once. Node's SQLite wants plain ? in order.
    const args = [];
    const sql = numbered.replace(/\?(\d+)/g, (_, n) => {
      args.push(values[n - 1]);
      return '?';
    });
    const s = db.prepare(sql);
    if (s.columns().length) return { results: s.all(...args).map((r) => ({ ...r })), meta: { changes: 0 } };
    return { results: [], meta: { changes: Number(s.run(...args).changes) } };
  };
  const prepare = (sql) => ({ bind: (...args) => ({ all: async () => exec(sql, args), run: async () => exec(sql, args), now: () => exec(sql, args) }) });
  const DB = { prepare, batch: async (list) => list.map((s) => s.now()) };
  const all = (table) => db.prepare(`SELECT * FROM ${table}`).all().map((r) => ({ ...r }));
  return { env: { INVITE_CODES: `${CODE},OTHER-CODE`, GROQ_API_KEY: 'fake', DB, ...keys }, row: () => all('check_ins')[0], counts: () => all('check_in_counts')[0], all, db };
}

const requests = [];
let pushStatus = 201;
let safety = 'SAFE';
globalThis.fetch = async (url, init) => {
  requests.push({ host: new URL(url).hostname, url, init });
  if (!url.includes('groq.com')) return new Response(null, { status: pushStatus });
  const system = JSON.parse(init.body).messages[0].content;
  const sort = { day: 'hard', key_points: ['Week was long'], themes: ['other'], on_mind: [], maybe_do: [], tiny_step: null };
  const content = system.startsWith('You are a safety') ? safety : system.startsWith('You sort') ? JSON.stringify(sort) : 'It sounds like a long week. You are tired.';
  return Response.json({ choices: [{ message: { content } }] });
};
const logs = [];
console.log = (...a) => logs.push(JSON.stringify(a));
console.error = (...a) => logs.push(JSON.stringify(a));

// 18 December 2026, India time. India is 5:30 ahead of UTC.
const india = (hhmm, day = '2026-12-18') => new Date(`${day}T${hhmm}:00+05:30`);
const EIGHT = 20 * 60;
const on = (env, o = {}, now = india('10:00')) => turnOn(env, CODE, { endpoint: GOOGLE, minute: EIGHT, tz: INDIA, ...o }, now);
const pushes = async (env, now) => {
  requests.length = 0;
  await runCheckIns(env, now);
  return requests.length;
};
const call = (env, path, method, body, code = CODE) =>
  worker.fetch(new Request(`https://x${path}`, { method, headers: { 'Content-Type': 'application/json', ...(code ? { 'X-Invite-Code': code } : {}) }, body: body && JSON.stringify(body) }), env);

const tests = {
  'sent at her time, once, in her own time zone': async () => {
    const { env, counts } = makeEnv();
    await on(env);
    assert.equal(await pushes(env, india('19:45')), 0);
    assert.equal(await pushes(env, india('20:00')), 1);
    assert.equal(await pushes(env, india('20:15')), 0);
    assert.equal(await pushes(env, india('20:00', '2026-12-19')), 1, 'again the next day');
    assert.equal(counts().sent, 2);
  },
  'two overlapping runs send once': async () => {
    const { env } = makeEnv();
    await on(env);
    requests.length = 0;
    await Promise.all([runCheckIns(env, india('20:00')), runCheckIns(env, india('20:00'))]);
    assert.equal(requests.length, 1);
  },
  'a late run still sends within the hour, then gives up for the day': async () => {
    const a = makeEnv();
    await on(a.env);
    assert.equal(await pushes(a.env, india('20:50')), 1);
    const b = makeEnv();
    await on(b.env);
    assert.equal(await pushes(b.env, india('21:05')), 0);
  },
  'daylight saving: 8 pm in New York in winter and summer': async () => {
    const { env } = makeEnv();
    await turnOn(env, CODE, { endpoint: APPLE, minute: EIGHT, tz: 'America/New_York' }, new Date('2026-03-01T12:00:00Z'));
    assert.equal(await pushes(env, new Date('2026-03-02T01:00:00Z')), 1);
    assert.equal(await pushes(env, new Date('2026-07-02T00:00:00Z')), 1);
    assert.equal(await pushes(env, new Date('2026-07-03T01:00:00Z')), 0);
  },
  'the push is empty, signed by us, and goes to the push service only': async () => {
    const { env } = makeEnv();
    await on(env, { endpoint: APPLE });
    await pushes(env, india('20:00'));
    const { url, init } = requests[0];
    assert.equal(url, APPLE);
    assert.equal(init.body, undefined);
    assert.deepEqual([init.headers.TTL, init.headers.Urgency, init.headers.Topic], ['3600', 'high', 'check-in']);
    const [head, claims, sig] = init.headers.Authorization.match(/t=([^,]+),/)[1].split('.');
    assert.ok(await crypto.subtle.verify({ name: 'ECDSA', hash: 'SHA-256' }, pair.publicKey, Buffer.from(sig, 'base64url'), Buffer.from(`${head}.${claims}`)));
    const c = JSON.parse(Buffer.from(claims, 'base64url'));
    assert.equal(c.aud, 'https://web.push.apple.com');
    assert.equal(c.sub, 'https://example.com');
    assert.ok(c.exp - india('20:00') / 1000 <= 86400);
  },
  'the signed pass is reused, not renewed every run': async () => {
    const { env } = makeEnv();
    await on(env);
    await turnOn(env, 'OTHER-CODE', { endpoint: `${GOOGLE}2`, minute: EIGHT + 60, tz: INDIA }, india('10:00'));
    await pushes(env, india('20:00'));
    const first = requests[0].init.headers.Authorization;
    await pushes(env, india('21:00'));
    assert.equal(requests[0].init.headers.Authorization, first);
  },
  'already wrote today: skipped today, back tomorrow, and the date is cleared': async () => {
    const { env, row } = makeEnv();
    await on(env);
    await stayQuiet(env, CODE, 1, india('13:00'));
    assert.equal(row().not_before, '2026-12-19');
    assert.equal(await pushes(env, india('20:00')), 0);
    await pushes(env, india('00:15', '2026-12-19'));
    assert.equal(row().not_before, null);
    assert.equal(await pushes(env, india('20:00', '2026-12-19')), 1);
  },
  '"today" is her day, not the UTC day': async () => {
    const { env } = makeEnv();
    await on(env, {}, india('21:00', '2026-12-17'));
    await stayQuiet(env, CODE, 1, india('02:00')); // still 17 December in UTC
    assert.equal(await pushes(env, india('20:00')), 0);
  },
  'after a crisis screen: skipped that day and the whole next day': async () => {
    const { env } = makeEnv();
    await on(env);
    await stayQuiet(env, CODE, 2, india('13:00'));
    await stayQuiet(env, CODE, 1, india('14:00')); // a later entry must not shorten it
    assert.equal(await pushes(env, india('20:00')), 0);
    assert.equal(await pushes(env, india('20:00', '2026-12-19')), 0);
    assert.equal(await pushes(env, india('20:00', '2026-12-20')), 1);
  },
  'at her daily cap: skipped': async () => {
    const { env, db, row } = makeEnv();
    await on(env);
    const set = (n) => db.prepare("INSERT OR REPLACE INTO daily_counts VALUES ('2026-12-18', ?, ?)").run(`code:${row().code_hash}`, n);
    set(5);
    assert.equal(await pushes(env, india('20:00')), 0);
    set(4);
    assert.equal(await pushes(env, india('20:15')), 1);
  },
  'turned on after today\'s time: starts tomorrow': async () => {
    const { env } = makeEnv();
    await on(env, {}, india('20:20'));
    assert.equal(await pushes(env, india('20:30')), 0);
    assert.equal(await pushes(env, india('20:00', '2026-12-19')), 1);
  },
  'turning on again or changing the time never gives a second one today': async () => {
    const { env } = makeEnv();
    await on(env);
    await pushes(env, india('20:00'));
    await on(env, { minute: EIGHT + 60 }, india('20:10'));
    assert.equal(await pushes(env, india('21:00')), 0);
    await sync(env, CODE, { endpoint: GOOGLE, minute: EIGHT + 120, tz: INDIA }, india('21:10'));
    assert.equal(await pushes(env, india('22:00')), 0);
  },
  'the phone can ask to start later, but not far ahead': async () => {
    const { env, row } = makeEnv();
    await on(env, { notBefore: '2026-12-20' });
    assert.equal(row().not_before, '2026-12-20');
    const b = makeEnv();
    await on(b.env, { notBefore: '2027-12-20' });
    assert.equal(b.row().not_before, null);
  },
  'expired address: deleted quietly, unless it is brand new': async () => {
    for (pushStatus of [410, 404]) {
      const { env, all, counts } = makeEnv();
      await on(env, {}, india('19:30'));
      await pushes(env, india('20:00'));
      assert.equal(all('check_ins').length, 1, 'new address kept');
      await pushes(env, india('20:00', '2026-12-19'));
      assert.equal(all('check_ins').length, 0);
      assert.deepEqual([counts().is_on, counts().sent], [0, 0]);
    }
    pushStatus = 500;
    const { env, all } = makeEnv();
    await on(env);
    await pushes(env, india('20:00'));
    assert.equal(all('check_ins').length, 1, 'other errors keep it');
    assert.equal(await pushes(env, india('20:15')), 0, 'and are not retried');
    pushStatus = 201;
  },
  'one phone per code, and the old phone is told': async () => {
    const { env, all, row } = makeEnv();
    await on(env);
    await on(env, { endpoint: APPLE });
    assert.equal(all('check_ins').length, 1);
    assert.equal(await sync(env, CODE, { endpoint: GOOGLE, minute: EIGHT, tz: INDIA }, india('11:00')), false);
    assert.equal(row().endpoint, APPLE);
    assert.equal(await sync(env, CODE, { endpoint: `${APPLE}new`, previous: APPLE, minute: EIGHT, tz: 'America/New_York' }, india('11:00')), true);
    assert.equal(row().tz, 'America/New_York');
  },
  'turning off deletes the address, time, zone and date; only counts stay': async () => {
    const { env, all, counts } = makeEnv();
    await call(env, '/api/check-ins', 'PUT', { endpoint: GOOGLE, minute: EIGHT, tz: INDIA });
    assert.equal(counts().is_on, 1);
    await call(env, '/api/event', 'POST', { kind: 'check_in_tapped' });
    const res = await call(env, '/api/check-ins', 'DELETE');
    assert.deepEqual(await res.json(), { status: 'ok', on: false });
    assert.deepEqual(all('check_ins'), []);
    assert.deepEqual(Object.keys(counts()), ['code_hash', 'is_on', 'sent', 'tapped']);
    assert.deepEqual([counts().is_on, counts().tapped], [0, 1]);
  },
  'bad settings are refused, and only real push services are called': async () => {
    const { env, all } = makeEnv();
    const bad = [{ endpoint: 'https://example.com/x' }, { endpoint: 'http://fcm.googleapis.com/x' }, { endpoint: 'https://fcm.googleapis.com.evil.com/x' }, { endpoint: 'https://fcm.googleapis.com:8443/x' }, { minute: 1201 }, { minute: -15 }, { minute: 1440 }, { tz: 'Mars/Base' }, { tz: null }];
    for (const b of bad) assert.equal(await on(env, b), false, JSON.stringify(b));
    assert.equal((await call(env, '/api/check-ins', 'PUT', { endpoint: GOOGLE, minute: EIGHT, tz: INDIA }, 'WRONG')).status, 401);
    assert.equal((await call(env, '/api/check-ins', 'GET', null, null)).status, 401);
    assert.equal(all('check_ins').length, 0);
  },
  'real entries set the date, and nothing she said is stored, logged or pushed': async () => {
    const { env, row, all } = makeEnv();
    const today = new Intl.DateTimeFormat('en-CA', { timeZone: INDIA }).format(new Date());
    const day = (n) => new Date(Date.parse(today) + n * 86400000).toISOString().slice(0, 10);
    const start = () => call(env, '/api/check-ins', 'PUT', { endpoint: GOOGLE, minute: 1425, tz: INDIA });
    const reset = async () => { await call(env, '/api/check-ins', 'DELETE'); await start(); };
    const say = async (text) => (await (await call(env, '/api/entry', 'POST', { text })).json()).status;
    await start();
    assert.equal(await say('GUAVA I said I would call the clinic tomorrow'), 'reply');
    assert.equal(row().not_before, day(1));
    await reset();
    safety = '';
    assert.equal(await say('GUAVA kept entry'), 'unchecked');
    assert.equal(row().not_before, day(1));
    await reset();
    safety = 'CONCERN';
    assert.equal(await say('GUAVA heavy entry'), 'crisis');
    assert.equal(row().not_before, day(2));
    safety = 'SAFE';
    await reset();
    assert.equal(await say('GUAVA I want to end my life'), 'crisis');
    assert.equal(row().not_before, day(2));
    await reset();
    await call(env, '/api/event', 'POST', { kind: 'crisis_shown', layer: 'A_browser' });
    assert.equal(row().not_before, day(2));
    await reset();
    await call(env, '/api/event', 'POST', { kind: 'crisis_shown', layer: 'link' });
    assert.equal(row().not_before, null, 'opening the help link is not an entry');
    const stored = JSON.stringify(['check_ins', 'check_in_counts', 'daily_counts', 'push_passes'].map(all));
    assert.doesNotMatch(stored, /guava|clinic|heavy|long week|TEST-CODE/i);
    assert.deepEqual(Object.keys(row()), ['code_hash', 'endpoint', 'minute', 'tz', 'not_before', 'created_at']);
  },
  'the scheduled run never calls Groq': async () => {
    const { env } = makeEnv();
    await on(env, { minute: 0 }, india('10:00'));
    requests.length = 0;
    for (let h = 0; h < 48; h++) await runCheckIns(env, new Date(india('00:00', '2026-12-19').getTime() + h * 900000 * 4));
    await worker.scheduled({}, env);
    assert.ok(requests.length >= 2);
    assert.ok(requests.every((r) => r.host === 'fcm.googleapis.com'));
  },
};

let failed = 0;
const say = (line) => process.stdout.write(`${line}\n`);
for (const [name, test] of Object.entries(tests)) {
  try {
    await test();
    say(`ok    ${name}`);
  } catch (err) {
    failed++;
    say(`FAIL  ${name}\n      ${err.stack.split('\n').slice(0, 6).join('\n      ')}`);
  }
}
const leaked = logs.filter((l) => /guava|clinic|fcm\.google|push\.apple|kolkata|TEST-CODE/i.test(l));
say(leaked.length ? `FAIL  private details in logs: ${leaked[0]}` : `ok    no words, addresses, zones or codes in ${logs.length} log lines`);
process.exit(failed || leaked.length ? 1 : 0);
