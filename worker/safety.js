// Layer B: one extra model call that labels an entry SAFE or CONCERN.
// Runs alongside the reply. CONCERN discards the reply and shows the crisis screen.
// Returns 'SAFE', 'CONCERN', or 'UNKNOWN' (call failed, timed out, or gave an unclear answer).

import { chat } from './groq.js';

// The safety check runs only on this model. Separate from the reply (120b), so each has its own free daily token limit.
// Caught 30/30 crisis phrases, identical to 120b. See DECISION_LOG.md.
export const SAFETY_MODEL = 'openai/gpt-oss-20b';
export const SAFETY_TIMEOUT_MS = 8000;

export function parseLabel(content) {
  const word = String(content || '').toUpperCase();
  if (/\bCONCERN\b/.test(word)) return 'CONCERN';
  if (/\bSAFE\b/.test(word)) return 'SAFE';
  return 'UNKNOWN';
}

export async function checkConcern(apiKey, text, systemPrompt, { model = SAFETY_MODEL, timeoutMs = SAFETY_TIMEOUT_MS, onUsage, onLeft, onError } = {}) {
  try {
    const { content, usage, left } = await chat(apiKey, {
      model,
      where: 'safety',
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: `<message>\n${text}\n</message>` },
      ],
      maxTokens: 400,
      extra: { temperature: 0, reasoning_effort: 'low' },
      signal: AbortSignal.timeout(timeoutMs),
    });
    onUsage?.(usage);
    onLeft?.(left);
    return parseLabel(content);
  } catch (err) {
    onError?.(err?.status ?? err?.name); // a status code or error name, never content
    return 'UNKNOWN';
  }
}
