// Invite codes and daily caps.
// Codes live in the INVITE_CODES secret (comma separated). The database only ever sees a hash of a code.
// Counts reset at 00:00 UTC. If the database fails, entries are refused (fail closed), so Groq is never
// used without a working cap.

const DEFAULT_CAP_PER_CODE = 5; // so one person can't use up the day for everyone
const DEFAULT_CAP_GLOBAL = 60; // 3 chat requests per entry, 200 free a day across two models: about 66

export function normaliseCode(code) {
  return String(code || '').toUpperCase().replace(/\s+/g, '');
}

export function isValidCode(env, code) {
  const wanted = normaliseCode(code);
  if (!wanted) return false;
  const codes = String(env.INVITE_CODES || '')
    .split(',')
    .map(normaliseCode)
    .filter(Boolean);
  return codes.includes(wanted);
}

export function caps(env) {
  return {
    perCode: Number(env.DAILY_CAP_PER_CODE) || DEFAULT_CAP_PER_CODE,
    global: Number(env.DAILY_CAP_GLOBAL) || DEFAULT_CAP_GLOBAL,
  };
}

function today() {
  return new Date().toISOString().slice(0, 10); // UTC date
}

export async function codeHash(code) {
  const bytes = new TextEncoder().encode(normaliseCode(code));
  const hash = await crypto.subtle.digest('SHA-256', bytes);
  return [...new Uint8Array(hash)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

const codeBucket = async (code) => `code:${await codeHash(code)}`;

// Before any Groq call: is there room today? Read only.
export async function hasRoom(env, code) {
  const { perCode, global } = caps(env);
  const day = today();
  const bucket = await codeBucket(code);
  const { results } = await env.DB.prepare(
    'SELECT bucket, count FROM daily_counts WHERE day = ?1 AND bucket IN (?2, ?3)'
  )
    .bind(day, bucket, 'global')
    .all();
  const count = (b) => results.find((r) => r.bucket === b)?.count || 0;
  return count(bucket) < perCode && count('global') < global;
}

// Count one entry. Returns { withinCap, day }. withinCap is false if this entry went over a cap
// (another entry got there first). Keep `day` so a refund lands on the same day.
export async function countEntry(env, code) {
  const { perCode, global } = caps(env);
  const day = today();
  const bucket = await codeBucket(code);
  const upsert = env.DB.prepare(
    'INSERT INTO daily_counts (day, bucket, count) VALUES (?1, ?2, 1) ' +
      'ON CONFLICT (day, bucket) DO UPDATE SET count = count + 1 RETURNING count'
  );
  const [mine, all] = await env.DB.batch([upsert.bind(day, bucket), upsert.bind(day, 'global')]);
  return { withinCap: mine.results[0].count <= perCode && all.results[0].count <= global, day };
}

// Give one entry back (Groq failed after we counted it). Never goes below zero.
export async function refundEntry(env, code, day) {
  const bucket = await codeBucket(code);
  const down = env.DB.prepare(
    'UPDATE daily_counts SET count = count - 1 WHERE day = ?1 AND bucket = ?2 AND count > 0'
  );
  await env.DB.batch([down.bind(day, bucket), down.bind(day, 'global')]);
}
