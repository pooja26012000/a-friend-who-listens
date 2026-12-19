// Talks to the Worker. The API key never reaches the browser: the Worker adds it.
// The invite code is sent with every request in the X-Invite-Code header.

export const LIMITS = {
  maxTextChars: 4000,
  maxAudioBytes: 10 * 1024 * 1024, // 10 MB
  maxAudioSeconds: 180, // 3 minutes
};

export const MESSAGES = {
  busy: 'I need a short break. Try again in a little while.',
  offline: "I couldn't reach the internet just now. Check your connection and try again.",
  tooLongText: "That's a lot to hold. Could you keep it under 4000 characters for now? You can always add more after.",
  tooBigAudio: 'That recording is a bit long for me. Could you keep it under 3 minutes?',
  cap: "That's all for today. I'll be here tomorrow.",
  silence: "I couldn't quite hear that. Take your time. You can try again, or type if that's easier.",
  kept: "I've kept what you said. I'll reply as soon as I can.",
  badCode: "That invite code didn't work. Please check it and try again.",
};

const EXTENSIONS = {
  'audio/webm': 'webm',
  'audio/mp4': 'mp4',
  'audio/ogg': 'ogg',
};

// An error the screens can act on: kind is 'invalid_code', 'cap' or 'error'.
export class EntryError extends Error {
  constructor(message, kind = 'error') {
    super(message);
    this.kind = kind;
  }
}

async function post(path, code, init) {
  let res;
  try {
    res = await fetch(path, {
      method: 'POST',
      ...init,
      headers: { ...(init.headers || {}), ...(code ? { 'X-Invite-Code': code } : {}) },
    });
  } catch {
    throw new EntryError(MESSAGES.offline);
  }
  const data = await res.json().catch(() => null);
  if (res.status === 401) throw new EntryError(data?.error || MESSAGES.badCode, 'invalid_code');
  if (res.status === 429) throw new EntryError(data?.error || MESSAGES.cap, 'cap');
  if (!res.ok || !data) throw new EntryError(data?.error || MESSAGES.busy);
  return data;
}

// Send either { text } or { audio: Blob, seconds }. `steps` is her Tiny steps setting.
// `mood` asks for a mood guess (voice only), and `voice` holds any comparisons with her usual voice.
// Resolves to { status: 'reply', transcript, reply, sort } | { status: 'crisis' } | { status: 'silence' }
// | { status: 'unchecked', transcript } when the safety check could not run (no reply is sent).
// sort is { on_mind, maybe_do, tiny_step } or null if the sort could not run.
export async function sendEntry(entry, code, { steps = true, mood = false, voice = null } = {}) {
  if (entry.text !== undefined) {
    return post('/api/entry', code, {
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: entry.text, steps, ...(entry.resend ? { resend: true } : {}) }),
    });
  }
  const baseType = entry.audio.type.split(';')[0];
  const form = new FormData();
  form.append('audio', entry.audio, `recording.${EXTENSIONS[baseType] || 'webm'}`);
  form.append('seconds', String(Math.round(entry.seconds)));
  form.append('steps', steps ? 'true' : 'false');
  if (mood) {
    form.append('mood', 'true');
    if (voice) form.append('voice', voice.join(','));
  }
  return post('/api/entry', code, { body: form });
}

export async function checkCode(code) {
  return post('/api/check-code', null, {
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ code }),
  });
}

// Check ins: only a notification address, a time, a time zone and a start date are ever sent.
const asJson = (method, body) => ({ method, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body) });
export const getPushKey = (code) => post('/api/check-ins', code, { method: 'GET' });
export const putCheckIns = (code, settings) => post('/api/check-ins', code, asJson('PUT', settings));
export const syncCheckIns = (code, settings) => post('/api/check-ins', code, asJson('POST', settings));
export const deleteCheckIns = (code) => post('/api/check-ins', code, { method: 'DELETE' });

// Pilot counts for the mood question: 'shown', 'yes', 'changed' or 'skipped', and whether the guess
// from words alone matched. Never which mood.
export const reportMood = (code, result, wordsMatched) =>
  reportEvent(code, { kind: 'mood', result, ...(wordsMatched === undefined ? {} : { wordsMatched }) });

// Count that a check in was tapped. No content.
export const reportCheckInTapped = (code) => reportEvent(code, { kind: 'check_in_tapped' });

function reportEvent(code, body) {
  fetch('/api/event', {
    method: 'POST',
    keepalive: true,
    headers: { 'Content-Type': 'application/json', ...(code ? { 'X-Invite-Code': code } : {}) },
    body: JSON.stringify(body),
  }).catch(() => {});
}

// Tell the Worker the crisis screen was shown. Never sends any content.
export const reportCrisisShown = (layer, code) => reportEvent(code, { kind: 'crisis_shown', layer });
