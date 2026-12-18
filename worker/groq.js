// Thin client for the Groq API. No retries: one call, and any failure becomes a GroqError.
// Never log request or response bodies here: they contain the user's words.

const BASE_URL = 'https://api.groq.com/openai/v1';

export const TRANSCRIBE_MODEL = 'whisper-large-v3-turbo';

export class GroqError extends Error {
  constructor(status, where) {
    super(`Groq ${where} failed with status ${status}`);
    this.status = status;
    this.where = where;
  }
}

export async function transcribe(apiKey, audioFile, fileName) {
  const form = new FormData();
  form.append('file', audioFile, fileName);
  form.append('model', TRANSCRIBE_MODEL);
  form.append('response_format', 'json');

  const res = await fetch(`${BASE_URL}/audio/transcriptions`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}` },
    body: form,
  });
  if (!res.ok) throw new GroqError(res.status, 'transcription');
  const data = await res.json();
  return (data.text || '').trim();
}

// Returns { content, usage, left }. `left` is how many requests this model has left today, from
// Groq's headers (0 if it doesn't say). `signal` lets the caller set a timeout.
export async function chat(apiKey, { model, messages, maxTokens, extra = {}, signal, where = 'chat' }) {
  const res = await fetch(`${BASE_URL}/chat/completions`, {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${apiKey}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      model,
      messages,
      max_completion_tokens: maxTokens,
      ...extra,
    }),
    signal,
  });
  if (!res.ok) throw new GroqError(res.status, where);
  const data = await res.json();
  return {
    content: (data.choices?.[0]?.message?.content || '').trim(),
    usage: data.usage || null,
    left: Number(res.headers.get('x-ratelimit-remaining-requests')) || 0,
  };
}
