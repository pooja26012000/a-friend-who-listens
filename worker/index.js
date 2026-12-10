// Cloudflare Worker: handles /api/*. Static files are served from dist/ by the assets config.
//
// Privacy rules for this file:
// - Nothing she says is stored.
// - Never log her text, transcript, reply or audio. Log only error kinds and status codes.

import { transcribe, GroqError } from './groq.js';
import { generateReply } from './reply.js';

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
  busy: "I need a short break. Try again in a little while.",
  tooLongText: "That's a lot to hold. Could you keep it under 4000 characters for now? You can always add more after.",
  tooBigAudio: "That recording is a bit long for me. Could you keep it under 3 minutes?",
  empty: "I didn't catch anything there. Could you try again, or type instead?",
  badRequest: "Something went wrong sending that. Could you try again?",
};

function json(body, status = 200) {
  return Response.json(body, {
    status,
    headers: { 'Cache-Control': 'no-store' },
  });
}

function fail(status, key) {
  return json({ error: MESSAGES[key] }, status);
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

    return { source: 'voice', audio, fileName };
  }

  return { error: [415, 'badRequest'] };
}

async function handleEntry(request, env) {
  if (!env.GROQ_API_KEY) {
    console.error('entry_error', { kind: 'missing_api_key' });
    return fail(503, 'busy');
  }

  const entry = await readEntry(request);
  if (entry.error) return fail(...entry.error);

  try {
    const transcript =
      entry.source === 'voice'
        ? await transcribe(env.GROQ_API_KEY, entry.audio, entry.fileName)
        : entry.text;

    if (!transcript) return fail(422, 'empty');

    const reply = await generateReply(env.GROQ_API_KEY, transcript);
    if (!reply) {
      console.error('entry_error', { kind: 'empty_reply' });
      return fail(502, 'busy');
    }

    return json({ transcript, reply });
  } catch (err) {
    // Log only what kind of failure it was. Never the user's words.
    if (err instanceof GroqError) {
      console.error('entry_error', { kind: 'groq', where: err.where, status: err.status });
    } else {
      console.error('entry_error', { kind: 'unexpected', name: err?.name });
    }
    return fail(503, 'busy');
  }
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);

    if (url.pathname === '/api/entry') {
      if (request.method !== 'POST') return json({ error: 'Method not allowed' }, 405);
      return handleEntry(request, env);
    }

    if (url.pathname === '/api/health') return json({ ok: true });

    return json({ error: 'Not found' }, 404);
  },
};
