// Optional daily check ins. Never uses Groq.
//
// What the server knows: a notification address, a time, a time zone, a hash of the invite code, a
// "not before" date and simple counts. It sends an EMPTY push. The text is written on her phone by
// src/sw.js, from entries that never leave it.
//
// Apple cancels notifications for an app that gets a push and shows nothing, so every reason to skip
// a day has to be decided here, before sending.

import { caps, codeHash } from './access.js';

const SLOT_MINUTES = 15;
const LATE_MINUTES = 60; // a late scheduled run still sends within the hour, then gives up for the day
const PUSH_TTL_SECONDS = 3600; // a phone that is off for longer misses today's, rather than getting it late at night
const MAX_PER_RUN = 40; // the free plan allows 50 outgoing requests per run
const NEW_ADDRESS_MS = 3600000; // a brand new address can briefly look dead, so don't delete it yet
const PASS_SECONDS = 12 * 3600;

// Only real push services, so this can't be used to make the Worker call other sites.
const PUSH_HOSTS = [/^fcm\.googleapis\.com$/, /\.push\.apple\.com$/, /\.push\.services\.mozilla\.com$/, /\.notify\.windows\.com$/];

export function addDays(day, n) {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

// Her local date and minutes after midnight. Throws if the time zone is unknown.
export function localNow(tz, now) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: tz, hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit',
  }).formatToParts(now);
  const get = (type) => parts.find((p) => p.type === type).value;
  return { day: `${get('year')}-${get('month')}-${get('day')}`, minute: Number(get('hour')) * 60 + Number(get('minute')) };
}

const later = (a, b) => ((a || '') > (b || '') ? a : b) || null;

function isPushAddress(value) {
  try {
    const url = new URL(value);
    return value.length <= 1000 && url.protocol === 'https:' && !url.port && PUSH_HOSTS.some((h) => h.test(url.hostname));
  } catch {
    return false;
  }
}

// Returns clean settings plus her local time, or null if anything is off.
function readSettings(body, now) {
  const { endpoint, minute, tz } = body || {};
  if (typeof endpoint !== 'string' || !isPushAddress(endpoint)) return null;
  if (!Number.isInteger(minute) || minute < 0 || minute >= 1440 || minute % SLOT_MINUTES !== 0) return null;
  if (typeof tz !== 'string' || tz.length > 64) return null;
  try {
    return { endpoint, minute, tz, local: localNow(tz, now) };
  } catch {
    return null;
  }
}

const setOn = (env, hash, on) =>
  env.DB.prepare('INSERT INTO check_in_counts (code_hash, is_on) VALUES (?1, ?2) ON CONFLICT (code_hash) DO UPDATE SET is_on = ?2').bind(hash, on ? 1 : 0);

// Turn on, or move to this phone. One phone per code, so there is never more than one check in a day.
export async function turnOn(env, code, body, now = new Date()) {
  const s = readSettings(body, now);
  if (!s) return false;
  const hash = await codeHash(code);
  const tomorrow = addDays(s.local.day, 1);
  // The phone may ask for a later start (she already wrote today). Never more than 2 days ahead.
  const asked = /^\d{4}-\d{2}-\d{2}$/.test(body.notBefore || '') && body.notBefore <= addDays(s.local.day, 2) ? body.notBefore : null;
  const notBefore = later(asked, s.local.minute >= s.minute ? tomorrow : null); // today's time has passed
  await env.DB.batch([
    env.DB.prepare(
      'INSERT INTO check_ins (code_hash, endpoint, minute, tz, not_before, created_at) VALUES (?1, ?2, ?3, ?4, ?5, ?6) ' +
        'ON CONFLICT (code_hash) DO UPDATE SET ' +
        'created_at = CASE WHEN endpoint = ?2 THEN created_at ELSE ?6 END, endpoint = ?2, minute = ?3, tz = ?4, ' +
        "not_before = NULLIF(MAX(COALESCE(not_before, ''), COALESCE(?5, '')), '')"
    ).bind(hash, s.endpoint, s.minute, s.tz, notBefore, now.getTime()),
    setOn(env, hash, true),
  ]);
  return true;
}

// The phone checks in with us when the app opens: new address, time or time zone.
// Returns true if check ins are still on for this phone.
export async function sync(env, code, body, now = new Date()) {
  const s = readSettings(body, now);
  if (!s) return false;
  const hash = await codeHash(code);
  const { results } = await env.DB.prepare('SELECT endpoint, minute, tz, not_before, created_at FROM check_ins WHERE code_hash = ?1').bind(hash).all();
  const row = results[0];
  if (!row || ![s.endpoint, body.previous].includes(row.endpoint)) return false; // turned off, or moved to another phone
  if (row.endpoint === s.endpoint && row.minute === s.minute && row.tz === s.tz) return true;
  const moved = row.minute !== s.minute || row.tz !== s.tz;
  const notBefore = later(row.not_before, moved && s.local.minute >= s.minute ? addDays(s.local.day, 1) : null);
  await env.DB.prepare('UPDATE check_ins SET endpoint = ?2, minute = ?3, tz = ?4, not_before = ?5, created_at = ?6 WHERE code_hash = ?1')
    .bind(hash, s.endpoint, s.minute, s.tz, notBefore, row.endpoint === s.endpoint ? row.created_at : now.getTime())
    .run();
  return true;
}

export async function turnOff(env, code) {
  const hash = await codeHash(code);
  await env.DB.batch([env.DB.prepare('DELETE FROM check_ins WHERE code_hash = ?1').bind(hash), setOn(env, hash, false)]);
}

export async function countTap(env, code) {
  await env.DB.prepare('UPDATE check_in_counts SET tapped = tapped + 1 WHERE code_hash = ?1').bind(await codeHash(code)).run();
}

// No check in for the next `days` days, counting today: 1 after an entry, 2 after a crisis screen.
// Stores only a date.
export async function stayQuiet(env, code, days, now = new Date()) {
  const hash = await codeHash(code);
  const { results } = await env.DB.prepare('SELECT tz FROM check_ins WHERE code_hash = ?1').bind(hash).all();
  if (!results.length) return;
  const until = addDays(localNow(results[0].tz, now).day, days);
  await env.DB.prepare("UPDATE check_ins SET not_before = MAX(COALESCE(not_before, ''), ?2) WHERE code_hash = ?1").bind(hash, until).run();
}

const b64url = (bytes) => btoa(String.fromCharCode(...new Uint8Array(bytes))).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
const fromB64url = (text) => Uint8Array.from(atob(text.replace(/-/g, '+').replace(/_/g, '/')), (c) => c.charCodeAt(0));

// The standard web push pass (VAPID): a short signed note saying who is sending.
async function signPass(env, origin, expires) {
  const point = fromB64url(env.VAPID_PUBLIC_KEY); // 0x04, then x and y
  const jwk = { kty: 'EC', crv: 'P-256', x: b64url(point.slice(1, 33)), y: b64url(point.slice(33, 65)), d: env.VAPID_PRIVATE_KEY };
  const key = await crypto.subtle.importKey('jwk', jwk, { name: 'ECDSA', namedCurve: 'P-256' }, false, ['sign']);
  const part = (value) => b64url(new TextEncoder().encode(JSON.stringify(value)));
  const body = `${part({ typ: 'JWT', alg: 'ES256' })}.${part({ aud: origin, exp: expires, sub: env.VAPID_SUBJECT })}`;
  return `${body}.${b64url(await crypto.subtle.sign({ name: 'ECDSA', hash: 'SHA-256' }, key, new TextEncoder().encode(body)))}`;
}

// One pass per push service, reused for hours.
async function getPasses(env, origins, now) {
  const seconds = Math.floor(now.getTime() / 1000);
  const id = (origin) => `${env.VAPID_PUBLIC_KEY.slice(0, 16)} ${origin}`;
  const { results } = await env.DB.prepare('SELECT id, token FROM push_passes WHERE expires_at > ?1').bind(seconds + 3600).all();
  const passes = {};
  const fresh = [];
  for (const origin of origins) {
    let token = results.find((r) => r.id === id(origin))?.token;
    if (!token) {
      token = await signPass(env, origin, seconds + PASS_SECONDS);
      fresh.push(env.DB.prepare('INSERT OR REPLACE INTO push_passes (id, token, expires_at) VALUES (?1, ?2, ?3)').bind(id(origin), token, seconds + PASS_SECONDS));
    }
    passes[origin] = token;
  }
  if (fresh.length) await env.DB.batch(fresh);
  return passes;
}

async function push(env, endpoint, pass) {
  try {
    const res = await fetch(endpoint, {
      method: 'POST',
      redirect: 'manual',
      signal: AbortSignal.timeout(10000),
      headers: { Authorization: `vapid t=${pass}, k=${env.VAPID_PUBLIC_KEY}`, TTL: String(PUSH_TTL_SECONDS), Urgency: 'high', Topic: 'check-in' },
    }); // no body: there is nothing to say from here
    return res.status;
  } catch (err) {
    return err?.name || 'error';
  }
}

// Runs every 15 minutes. Returns { sent, removed, failed: [status] } for the content-free log.
export async function runCheckIns(env, now = new Date()) {
  const { results } = await env.DB.prepare(
    "SELECT c.*, COALESCE(d.count, 0) AS used FROM check_ins c LEFT JOIN daily_counts d ON d.day = ?1 AND d.bucket = 'code:' || c.code_hash"
  )
    .bind(now.toISOString().slice(0, 10))
    .all();

  const due = [];
  const changes = [];
  for (const row of results) {
    const local = localNow(row.tz, now);
    const late = local.minute - row.minute;
    const free = !row.not_before || row.not_before <= local.day;
    if (free && late >= 0 && late < LATE_MINUTES && row.used < caps(env).perCode && due.length < MAX_PER_RUN) due.push({ ...row, day: local.day });
    else if (row.not_before && free) {
      changes.push(env.DB.prepare('UPDATE check_ins SET not_before = NULL WHERE code_hash = ?1 AND not_before = ?2').bind(row.code_hash, row.not_before));
    }
  }
  if (changes.length) await env.DB.batch(changes);
  if (!due.length) return { sent: 0, removed: 0, failed: [] };

  // Claim today first, so two overlapping runs can never send twice. A failed push is not retried.
  const claims = await env.DB.batch(
    due.map((r) =>
      env.DB.prepare('UPDATE check_ins SET not_before = ?2 WHERE code_hash = ?1 AND (not_before IS NULL OR not_before <= ?3)').bind(r.code_hash, addDays(r.day, 1), r.day)
    )
  );
  const claimed = due.filter((_, i) => claims[i].meta.changes === 1);
  const passes = await getPasses(env, new Set(claimed.map((r) => new URL(r.endpoint).origin)), now);
  const statuses = await Promise.all(claimed.map((r) => push(env, r.endpoint, passes[new URL(r.endpoint).origin])));

  const after = [];
  const out = { sent: 0, removed: 0, failed: [] };
  claimed.forEach((r, i) => {
    const status = statuses[i];
    if (status >= 200 && status < 300) {
      out.sent++;
      after.push(env.DB.prepare('UPDATE check_in_counts SET sent = sent + 1 WHERE code_hash = ?1').bind(r.code_hash));
    } else if ((status === 404 || status === 410) && now.getTime() - r.created_at > NEW_ADDRESS_MS) {
      out.removed++;
      after.push(env.DB.prepare('DELETE FROM check_ins WHERE code_hash = ?1 AND endpoint = ?2').bind(r.code_hash, r.endpoint), setOn(env, r.code_hash, false));
    } else out.failed.push(status);
  });
  if (after.length) await env.DB.batch(after);
  return out;
}
