// Cloudflare Worker: handles /api/*. Static files are served from dist/ by the assets config.
//
// Privacy rules for this file:
// - Nothing she says is stored.
// - Never log her text, transcript, reply or audio. Log only event kinds and status codes.
//
// Order for every entry:
//   1. invite code  2. daily caps  3. transcribe (voice)  4. silence check (not counted)
//   5. count it  6. Layer A phrase check  7. Layer B model check alongside the reply
//   8. the sort, only if the reply will be shown

import { transcribe, GroqError } from './groq.js';
import { generateReply, REPLY_MODEL } from './reply.js';
import { checkConcern, SAFETY_MODEL } from './safety.js';
import { sortWhereThereIsRoom } from './sort.js';
import { isSilentTranscript, unclearSpeech } from './silence.js';
import { isValidCode, hasRoom, countEntry, refundEntry } from './access.js';
import { countTap, runCheckIns, stayQuiet, sync, turnOff, turnOn } from './checkins.js';
import { countMood } from './moodcounts.js';
import { VOICE_NOTES } from '../shared/moods.js';
import { layerA } from '../shared/crisis.js';
import { prompts } from './prompts/index.js';

const MAX_TEXT_CHARS = 4000;
const MAX_RESEND_CHARS = 8000; // a kept 3 minute voice entry comes back as text and can run longer
const MAX_AUDIO_BYTES = 10 * 1024 * 1024; // 10 MB
const MAX_AUDIO_SECONDS = 180; // 3 minutes, enforced on the phone; double-checked here

// Audio types we accept, and the file name Groq needs to recognise each one.
const AUDIO_TYPES = {
  'audio/webm': 'recording.webm', // Chrome, Firefox, Android
  'audio/mp4': 'recording.mp4', // iPhone Safari
  'audio/x-m4a': 'recording.m4a',
  'audio/ogg': 'recording.ogg',
  'audio/mpeg': 'recording.mp3',
  'audio/wav': 'recording.wav',
};

const MESSAGES = {
  busy: 'I need a short break. Try again in a little while.',
  cap: "That's all for today. I'll be here tomorrow.",
  badCode: "That invite code didn't work. Please check it and try again.",
  tooLongText: "That's a lot to hold. Could you keep it under 4000 characters for now? You can always add more after.",
  tooBigAudio: 'That recording is a bit long for me. Could you keep it under 3 minutes?',
  empty: "I didn't catch anything there. Could you try again, or type instead?",
  badRequest: 'Something went wrong sending that. Could you try again?',
};

// Events we allow the browser to report. Never any content.
const BROWSER_EVENTS = {
  crisis_shown: new Set(['A_browser', 'link']),
};

function json(body, status = 200) {
  return Response.json(body, { status, headers: { 'Cache-Control': 'no-store' } });
}

function fail(status, key, extra = {}) {
  return json({ status: extra.status || 'error', error: MESSAGES[key] }, status);
}

function logEvent(kind, detail = {}) {
  console.log('event', { kind, ...detail });
}

function logError(detail) {
  console.error('entry_error', detail);
}

async function readEntry(request) {
  const type = request.headers.get('Content-Type') || '';

  if (type.startsWith('application/json')) {
    const body = await request.json().catch(() => null);
    const text = typeof body?.text === 'string' ? body.text.trim() : '';
    if (!text) return { error: [400, 'empty'] };
    if (text.length > (body.resend === true ? MAX_RESEND_CHARS : MAX_TEXT_CHARS)) return { error: [413, 'tooLongText'] };
    return { source: 'text', text, steps: body.steps !== false };
  }

  if (type.startsWith('multipart/form-data')) {
    const declared = Number(request.headers.get('Content-Length') || 0);
    if (declared > MAX_AUDIO_BYTES + 64 * 1024) return { error: [413, 'tooBigAudio'] };

    const form = await request.formData().catch(() => null);
    const audio = form?.get('audio');
    if (!audio || typeof audio === 'string' || audio.size === 0) return { error: [400, 'empty'] };
    if (audio.size > MAX_AUDIO_BYTES) return { error: [413, 'tooBigAudio'] };

    const seconds = Number(form.get('seconds') || 0);
    if (seconds > MAX_AUDIO_SECONDS + 2) return { error: [413, 'tooBigAudio'] };

    const baseType = (audio.type || '').split(';')[0].trim().toLowerCase();
    const fileName = AUDIO_TYPES[baseType];
    if (!fileName) return { error: [415, 'badRequest'] };

    // Only if she turned on "Notice how I sound": ask for a mood, with any comparisons her phone made.
    // Anything that isn't one of our fixed phrases is ignored, so no numbers can get through.
    let moods;
    if (form.get('mood') === 'true') {
      const notes = String(form.get('voice') || '').split(',').filter((n) => VOICE_NOTES.includes(n));
      // "About the same as usual" adds nothing to the words, so it is treated like no voice notes.
      const different = [...new Set(notes)].filter((n) => n !== 'about the same as usual');
      moods = { prompt: prompts.sortMood, voice: different.length ? different : null };
    }

    return { source: 'voice', audio, fileName, seconds, steps: form.get('steps') !== 'false', moods };
  }

  return { error: [415, 'badRequest'] };
}

// She wrote today (1), or an entry showed the crisis screen (2): no check in for that many days.
// Runs after the answer is sent, and never affects it.
function quietCheckIns(env, ctx, code, days) {
  const work = stayQuiet(env, code, days).catch((err) => logError({ kind: 'check_in_quiet', name: err?.name }));
  return ctx ? ctx.waitUntil(work) : work;
}

async function handleEntry(request, env, ctx) {
  // 1. Invite code. No valid code, no Groq call.
  const code = request.headers.get('X-Invite-Code');
  if (!isValidCode(env, code)) return fail(401, 'badCode', { status: 'invalid_code' });

  if (!env.GROQ_API_KEY || !env.DB) {
    logError({ kind: 'missing_config' });
    return fail(503, 'busy');
  }

  // 2. Daily caps, before any Groq call. If the database fails, refuse (fail closed).
  try {
    if (!(await hasRoom(env, code))) {
      logEvent('cap_reached');
      return fail(429, 'cap', { status: 'cap' });
    }
  } catch (err) {
    logError({ kind: 'db', step: 'check', name: err?.name });
    return fail(503, 'busy');
  }

  const entry = await readEntry(request);
  if (entry.error) return fail(...entry.error);

  let countedDay = null; // set once this entry is counted, so a Groq failure can refund it
  try {
    // 3. Transcribe voice. 4. Silence is not counted and gets no reply.
    let text = entry.text;
    if (entry.source === 'voice') {
      const heard = await transcribe(env.GROQ_API_KEY, entry.audio, entry.fileName);
      text = heard.text;
      if (isSilentTranscript(text, entry.seconds)) {
        logEvent('silence');
        return json({ status: 'silence' });
      }
      // Wrong language or mostly guessing: same gentle message, before anything relies on the words.
      const unclear = unclearSpeech(heard);
      if (unclear) {
        logEvent('unclear_speech', { reason: unclear });
        return json({ status: 'silence' });
      }
    }

    // 5. Count it.
    let counted;
    try {
      counted = await countEntry(env, code);
    } catch (err) {
      logError({ kind: 'db', step: 'count', name: err?.name });
      return fail(503, 'busy');
    }
    countedDay = counted.day;
    if (!counted.withinCap) {
      logEvent('cap_reached');
      return fail(429, 'cap', { status: 'cap' });
    }

    // 6. Layer A: fixed phrases. No model call at all if it matches.
    if (layerA(text)) {
      logEvent('crisis_shown', { layer: 'A' });
      await quietCheckIns(env, ctx, code, 2);
      return json({ status: 'crisis' });
    }

    // 7. Layer B alongside the reply. CONCERN discards everything.
    let safetyError = 'unclear_answer';
    const left = {}; // requests left today per model, for choosing where the sort runs
    const [replyResult, label] = await Promise.all([
      generateReply(env.GROQ_API_KEY, text, prompts.listening, {
        // Content-free counts of the reply guard, for the user zero week.
        onCheck: ({ reason, trimmed }) => {
          if (reason) logEvent('reply_rejected', { reason });
          else if (trimmed) logEvent('reply_trimmed');
        },
        onLeft: (n) => (left[REPLY_MODEL] = n),
      }).then(
        (reply) => ({ reply }),
        (error) => ({ error })
      ),
      checkConcern(env.GROQ_API_KEY, text, prompts.crisisCheck, {
        onError: (e) => (safetyError = e),
        onLeft: (n) => (left[SAFETY_MODEL] = n),
      }),
    ]);

    if (label === 'CONCERN') {
      logEvent('crisis_shown', { layer: 'B' });
      await quietCheckIns(env, ctx, code, 2);
      return json({ status: 'crisis' });
    }
    // Never show an unchecked reply. Her words go back to her phone, which keeps them and offers
    // Try again. The generated reply is dropped, and the entry does not use up her daily count.
    if (label !== 'SAFE') {
      logError({ kind: 'safety_check_unavailable', status: safetyError });
      await refund(env, code, countedDay);
      await quietCheckIns(env, ctx, code, 1);
      return json({ status: 'unchecked', transcript: text });
    }

    if (replyResult.error) throw replyResult.error;
    if (!replyResult.reply) {
      logError({ kind: 'empty_reply' });
      await refund(env, code, countedDay);
      return fail(502, 'busy');
    }

    // 8. The sort never blocks the reply. If it failed, the lists and step are simply hidden.
    // No tiny step when steps are off.
    let sortError = null;
    const sorted = await sortWhereThereIsRoom(env.GROQ_API_KEY, text, prompts.sort, left, { moods: entry.moods, onError: (e) => (sortError = e) });
    let sort = null;
    if (sorted) {
      sort = { ...sorted };
      if (!entry.steps) sort.tiny_step = null;
    } else {
      logError({ kind: 'sort_unavailable', status: sortError });
    }

    await quietCheckIns(env, ctx, code, 1);
    return json({ status: 'reply', transcript: text, reply: replyResult.reply, sort });
  } catch (err) {
    // Log only what kind of failure it was. Never the user's words.
    if (err instanceof GroqError) {
      logError({ kind: 'groq', where: err.where, status: err.status });
    } else {
      logError({ kind: 'unexpected', name: err?.name });
    }
    await refund(env, code, countedDay);
    return fail(503, 'busy');
  }
}

// Give the count back when Groq fails after counting, so it doesn't use one of her daily entries.
async function refund(env, code, day) {
  if (!day) return; // not counted yet (for example, transcription failed first)
  try {
    await refundEntry(env, code, day);
    logEvent('count_refunded');
  } catch (err) {
    logError({ kind: 'db', step: 'refund', name: err?.name });
  }
}

async function handleCheckCode(request, env) {
  const body = await request.json().catch(() => null);
  if (!isValidCode(env, body?.code)) return fail(401, 'badCode', { status: 'invalid_code' });
  return json({ status: 'ok' });
}

async function handleEvent(request, env, ctx) {
  const code = request.headers.get('X-Invite-Code');
  if (!isValidCode(env, code)) return new Response(null, { status: 204 });
  const body = await request.json().catch(() => null);
  const allowed = BROWSER_EVENTS[body?.kind];
  if (allowed && allowed.has(body?.layer)) {
    logEvent(body.kind, { layer: body.layer });
    // Typed words the phone stopped before sending. Opening the screen from a link is not an entry.
    if (body.layer === 'A_browser') await quietCheckIns(env, ctx, code, 2);
  }
  if (body?.kind === 'mood') await countMood(env, code, body.result, body.wordsMatched).catch((err) => logError({ kind: 'mood_count', name: err?.name }));
  if (body?.kind === 'check_in_tapped') await countTap(env, code).catch((err) => logError({ kind: 'check_in_tap', name: err?.name }));
  return new Response(null, { status: 204 });
}

// Check ins: GET the public key, PUT to turn on, POST to sync when the app opens, DELETE to turn off.
async function handleCheckIns(request, env) {
  const code = request.headers.get('X-Invite-Code');
  if (!isValidCode(env, code)) return fail(401, 'badCode', { status: 'invalid_code' });
  if (!env.VAPID_PUBLIC_KEY || !env.VAPID_PRIVATE_KEY || !env.VAPID_SUBJECT || !env.DB) {
    logError({ kind: 'missing_config', what: 'check_ins' });
    return fail(503, 'busy');
  }
  try {
    if (request.method === 'GET') return json({ status: 'ok', key: env.VAPID_PUBLIC_KEY });
    if (request.method === 'DELETE') {
      await turnOff(env, code);
      return json({ status: 'ok', on: false });
    }
    const body = await request.json().catch(() => null);
    if (request.method === 'PUT') return (await turnOn(env, code, body)) ? json({ status: 'ok', on: true }) : fail(400, 'badRequest');
    if (request.method === 'POST') return json({ status: 'ok', on: await sync(env, code, body) });
    return json({ error: 'Method not allowed' }, 405);
  } catch (err) {
    logError({ kind: 'check_ins', name: err?.name });
    return fail(503, 'busy');
  }
}

export default {
  // Every 15 minutes (wrangler.jsonc). Never uses Groq.
  async scheduled(_event, env) {
    try {
      const { sent, removed, failed } = await runCheckIns(env);
      if (sent || removed) logEvent('check_ins', { sent, removed });
      if (failed.length) logError({ kind: 'check_in_push', status: failed });
    } catch (err) {
      logError({ kind: 'check_in_run', name: err?.name });
    }
  },

  async fetch(request, env, ctx) {
    const url = new URL(request.url);
    const post = request.method === 'POST';

    if (url.pathname === '/api/entry') {
      return post ? handleEntry(request, env, ctx) : json({ error: 'Method not allowed' }, 405);
    }
    if (url.pathname === '/api/check-code') {
      return post ? handleCheckCode(request, env) : json({ error: 'Method not allowed' }, 405);
    }
    if (url.pathname === '/api/event') {
      return post ? handleEvent(request, env, ctx) : json({ error: 'Method not allowed' }, 405);
    }
    if (url.pathname === '/api/check-ins') return handleCheckIns(request, env);
    if (url.pathname === '/api/health') return json({ ok: true });

    return json({ error: 'Not found' }, 404);
  },
};
