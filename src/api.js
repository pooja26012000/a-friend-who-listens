// Talks to the Worker. The API key never reaches the browser: the Worker adds it.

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
};

const EXTENSIONS = {
  'audio/webm': 'webm',
  'audio/mp4': 'mp4',
  'audio/ogg': 'ogg',
};

// Send either { text } or { audio: Blob, seconds }. Resolves to { transcript, reply }.
export async function sendEntry(entry) {
  let init;
  if (entry.text !== undefined) {
    init = {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text: entry.text }),
    };
  } else {
    const baseType = entry.audio.type.split(';')[0];
    const form = new FormData();
    form.append('audio', entry.audio, `recording.${EXTENSIONS[baseType] || 'webm'}`);
    form.append('seconds', String(Math.round(entry.seconds)));
    init = { method: 'POST', body: form };
  }

  let res;
  try {
    res = await fetch('/api/entry', init);
  } catch {
    throw new Error(MESSAGES.offline);
  }

  const data = await res.json().catch(() => null);
  if (!res.ok || !data?.reply) throw new Error(data?.error || MESSAGES.busy);
  return data;
}
