// The listening reply. Kept in its own module so it can later become a tool or agent.
// Input: what she said (plain text) and the system prompt. Output: a short listening reply,
// or '' if the model produced something we must not show (the caller treats '' as a failure).

import { chat } from './groq.js';

// Production model on Groq's free plan. See DECISION_LOG.md for why.
export const REPLY_MODEL = 'openai/gpt-oss-120b';

const MAX_REPLY_CHARS = 600;
const MAX_SENTENCES = 4;

// Open models occasionally "run on" past the reply: leaked end markers, URLs, or a made-up
// "User:" conversation. Keep only the first clean paragraph, and reject anything still odd.
// Returns { text, reason, trimmed }: text is '' when rejected, reason says why (never content),
// trimmed is true when extra text after the first paragraph or a marker was cut off.
export function checkReply(raw) {
  const original = String(raw || '');
  let text = original.split(/<\|[^|]*\|>/)[0]; // cut at any special token such as <|endoftext|>
  text = text.split(/\n\s*\n/)[0]; // first paragraph only
  const trimmed = text.trim().length < original.trim().length;
  text = text.replace(/\s+/g, ' ').trim();
  const reject = (reason) => ({ text: '', reason, trimmed });
  if (!text) return reject('empty');
  if (/https?:\/\/|www\.|\burl:/i.test(text)) return reject('url');
  if (/(^|\s)(user|assistant|system)\s*:/i.test(text)) return reject('role_label');
  if (/how can i (assist|help) you/i.test(text)) return reject('assistant_phrase');
  if (text.length > MAX_REPLY_CHARS) return reject('too_long');
  const sentences = text.split(/(?<=[.!?\u2026])\s+/).filter((s) => /\p{L}/u.test(s));
  if (sentences.length > MAX_SENTENCES) return reject('too_many_sentences');
  return { text, reason: null, trimmed };
}

export function cleanReply(raw) {
  return checkReply(raw).text;
}

// onCheck({ reason, trimmed }) lets the Worker log guard results without any content.
export async function generateReply(apiKey, text, systemPrompt, { onUsage, onCheck, onLeft } = {}) {
  const { content, usage, left } = await chat(apiKey, {
    model: REPLY_MODEL,
    where: 'reply',
    messages: [
      { role: 'system', content: systemPrompt },
      { role: 'user', content: text },
    ],
    // gpt-oss is a reasoning model: thinking tokens count toward this cap,
    // so leave room for them while keeping the visible reply short.
    maxTokens: 600,
    extra: { temperature: 0.7, reasoning_effort: 'low', stop: ['<|endoftext|>', '\nUser', '\n\nUser'] },
  });
  onUsage?.(usage);
  onLeft?.(left);
  const checked = checkReply(content);
  onCheck?.({ reason: checked.reason, trimmed: checked.trimmed });
  return checked.text;
}
