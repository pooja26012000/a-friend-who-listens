// Thin client for the Groq API. No retries: one call, and any failure becomes a GroqError.
// Never log request or response bodies here: they contain the user's words.

const BASE_URL = 'https://api.groq.com/openai/v1';

// The larger speech model first. Each has its own free daily limit, so the second is tried once when the
// first has no room left or is down.
export const TRANSCRIBE_MODELS = ['whisper-large-v3', 'whisper-large-v3-turbo'];

export class GroqError extends Error {
  constructor(status, where) {
    super(`Groq ${where} failed with status ${status}`);
    this.status = status;
    this.where = where;
  }
}

// Returns { text, language, confidence }. `confidence` is the model's own average score: near 0 is sure,
// below -1 is mostly guessing. Language and confidence are null if it doesn't say.
export async function transcribe(apiKey, audioFile, fileName) {
  const [first, second] = TRANSCRIBE_MODELS;
  try {
    return await transcribeWith(first, apiKey, audioFile, fileName);
  } catch (err) {
    if (!(err instanceof GroqError) || (err.status !== 429 && err.status < 500)) throw err;
    return transcribeWith(second, apiKey, audioFile, fileName);
  }
}

async function transcribeWith(model, apiKey, audioFile, fileName) {
  const form = new FormData();
  form.append('file', audioFile, fileName);
  form.append('model', model);
  form.append('response_format', 'verbose_json');

  const res = await fetch(`${BASE_URL}/audio/transcriptions`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}` },
    body: form,
  });
  if (!res.ok) throw new GroqError(res.status, 'transcription');
  const data = await res.json();
  const segments = (data.segments || []).filter((s) => Number.isFinite(s.avg_logprob));
  const seconds = (s) => Math.max(0.1, (s.end || 0) - (s.start || 0));
  const total = segments.reduce((sum, s) => sum + seconds(s), 0);
  return {
    text: (data.text || '').trim(),
    language: typeof data.language === 'string' ? data.language.toLowerCase() : null,
    confidence: total ? segments.reduce((sum, s) => sum + s.avg_logprob * seconds(s), 0) / total : null,
  };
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
