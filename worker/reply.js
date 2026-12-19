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
  const sentences = text.split(/(?<=[.!?\u2026\u0964])\s+/).filter((s) => /\p{L}/u.test(s));
  if (sentences.length > MAX_SENTENCES) return reject('too_many_sentences');
  return { text, reason: null, trimmed };
}

export function cleanReply(raw) {
  return checkReply(raw).text;
}

// Added to the prompt only for Hindi and Hinglish entries. Any mention of Hindi in the main prompt made
// the model answer some English entries in Hindi, so the language is decided here, not by the model.
const HINDI_NOTE = 'She wrote in Hindi. Reply only in Hindi, in Hindi script. She is a woman: use the feminine form for her, such as "आप कर रही हैं" and "आप थक गई हैं".';
const HINGLISH_NOTE = 'She wrote in Hinglish. Reply only in Hinglish, and write every word in English letters, never in Hindi script. She is a woman: use the feminine form for her, such as "aap kar rahi hain" and "aap thak gayi hain".';
// Common Hindi words in English letters that are not also English words ("main" and "the" are).
const HINGLISH_WORDS = new Set('hai hain hoon hun nahi nahin kya kyun mujhe mera meri mere bahut bohot kuch aur tha thi raha rahi rahe gaya gayi gaye yaar lag karna karne mein bhi toh aaj ghar sab'.split(' '));

export function languageOf(text) {
  if (/\p{Script=Devanagari}/u.test(text)) return 'hindi';
  const all = text.toLowerCase().match(/[a-z]+/g) || [];
  const hits = all.filter((w) => HINGLISH_WORDS.has(w));
  return new Set(hits).size >= 2 && hits.length / all.length >= 0.2 ? 'hinglish' : 'english';
}
const NOTES = { hindi: `\n${HINDI_NOTE}`, hinglish: `\n${HINGLISH_NOTE}`, english: '' };

// onCheck({ reason, trimmed }) lets the Worker log guard results without any content.
export async function generateReply(apiKey, text, systemPrompt, { onUsage, onCheck, onLeft } = {}) {
  const { content, usage, left } = await chat(apiKey, {
    model: REPLY_MODEL,
    where: 'reply',
    messages: [
      { role: 'system', content: systemPrompt.trimEnd() + NOTES[languageOf(text)] },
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
