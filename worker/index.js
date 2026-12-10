// Cloudflare Worker: handles /api/*. Static files are served from dist/ by the assets config.
//
// Privacy rules for this file:
// - Nothing she says is stored.
// - Never log her text, transcript, reply or audio. Log only event kinds and status codes.
//
// Order for every entry:
//   1. invite code  2. daily caps  3. transcribe (voice)  4. silence check (not counted)
//   5. count it  6. Layer A phrase check  7. Layer B model check alongside the reply

import { transcribe, GroqError } from './groq.js';
import { generateReply } from './reply.js';
import { checkConcern } from './safety.js';
import { isSilentTranscript } from './silence.js';
import { isValidCode, hasRoom, countEntry } from './access.js';
import { layerA } from '../shared/crisis.js';
import { prompts } from './prompts/index.js';

const MAX_TEXT_CHARS = 4000;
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
    if (text.length > MAX_TEXT_CHARS) return { error: [413, 'tooLongText'] };
    return { source: 'text', text };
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

    return { source: 'voice', audio, fileName, seconds };
  }

  return { error: [415, 'badRequest'] };
}

async function handleEntry(request, env) {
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

  try {
    // 3. Transcribe voice. 4. Silence is not counted and gets no reply.
    let text = entry.text;
    if (entry.source === 'voice') {
      text = await transcribe(env.GROQ_API_KEY, entry.audio, entry.fileName);
      if (isSilentTranscript(text, entry.seconds)) {
        logEvent('silence');
        return json({ status: 'silence' });
      }
    }

    // 5. Count it.
    let withinCap;
    try {
      withinCap = await countEntry(env, code);
    } catch (err) {
      logError({ kind: 'db', step: 'count', name: err?.name });
      return fail(503, 'busy');
    }
    if (!withinCap) {
      logEvent('cap_reached');
      return fail(429, 'cap', { status: 'cap' });
    }

    // 6. Layer A: fixed phrases. No model call at all if it matches.
    if (layerA(text)) {
      logEvent('crisis_shown', { layer: 'A' });
      return json({ status: 'crisis' });
    }

    // 7. Layer B alongside the reply. CONCERN discards the reply.
    const [replyResult, label] = await Promise.all([
      generateReply(env.GROQ_API_KEY, text, prompts.listening).then(
        (reply) => ({ reply }),
        (error) => ({ error })
      ),
      checkConcern(env.GROQ_API_KEY, text, prompts.crisisCheck),
    ]);

    if (label === 'CONCERN') {
      logEvent('crisis_shown', { layer: 'B' });
      return json({ status: 'crisis' });
    }
    if (label === 'UNKNOWN') logError({ kind: 'safety_check_unavailable' });

    if (replyResult.error) throw replyResult.error;
    if (!replyResult.reply) {
      logError({ kind: 'empty_reply' });
      return fail(502, 'busy');
    }

    return json({ status: 'reply', transcript: text, reply: replyResult.reply });
  } catch (err) {
    // Log only what kind of failure it was. Never the user's words.
    if (err instanceof GroqError) {
      logError({ kind: 'groq', where: err.where, status: err.status });
    } else {
      logError({ kind: 'unexpected', name: err?.name });
    }
    return fail(503, 'busy');
  }
}

async function handleCheckCode(request, env) {
  const body = await request.json().catch(() => null);
  if (!isValidCode(env, body?.code)) return fail(401, 'badCode', { status: 'invalid_code' });
  return json({ status: 'ok' });
}

async function handleEvent(request, env) {
  if (!isValidCode(env, request.headers.get('X-Invite-Code'))) return new Response(null, { status: 204 });
  const body = await request.json().catch(() => null);
  const allowed = BROWSER_EVENTS[body?.kind];
  if (allowed && allowed.has(body?.layer)) logEvent(body.kind, { layer: body.layer });
  return new Response(null, { status: 204 });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const post = request.method === 'POST';

    if (url.pathname === '/api/entry') {
      return post ? handleEntry(request, env) : json({ error: 'Method not allowed' }, 405);
    }
    if (url.pathname === '/api/check-code') {
      return post ? handleCheckCode(request, env) : json({ error: 'Method not allowed' }, 405);
    }
    if (url.pathname === '/api/event') {
      return post ? handleEvent(request, env) : json({ error: 'Method not allowed' }, 405);
    }
    if (url.pathname === '/api/health') return json({ ok: true });

    return json({ error: 'Not found' }, 404);
  },
};
