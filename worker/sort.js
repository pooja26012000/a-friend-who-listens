// Feelings and tasks sort: one JSON-only call after the reply.
// Returns { on_mind: [], maybe_do: [], tiny_step: string|null }, or null if the call fails.
// The model also labels the day good, hard or mixed; on a good day code removes the step.
// Code-level guards make sure nothing is invented: every phrase must share words with her entry,
// and the tiny step must be one of the maybe_do items.

import { chat } from './groq.js';

// Shares the free daily token budget with the safety check (both on 20b). See DECISION_LOG.md.
export const SORT_MODEL = 'openai/gpt-oss-20b';
export const SORT_TIMEOUT_MS = 8000;

const MAX_ITEMS = 3;
const MAX_PHRASE_CHARS = 60;
const STOP = new Set(
  'a an the and or but to of in on at for with about from into my me i im ive id you your it its is are was were be been being am do did does done have has had this that these those so just really very more some any one all not no get got go going want need feel feeling felt like still again today tonight'.split(' ')
);
const ADVICE = /\b(should|try|make sure|remember|consider|maybe you|you could|self[- ]care)\b/i;

function words(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[‘’']/g, '')
    .split(/[^\p{L}\p{N}]+/u)
    .filter((w) => w.length >= 3 && !STOP.has(w));
}

// A phrase is "from her words" if at least half of its meaningful words (matched on their
// first 4 letters, so "replying" matches "reply") appear in the entry.
export function isFromHerWords(phrase, entryText) {
  const entryStems = new Set(words(entryText).map((w) => w.slice(0, 4)));
  const own = words(phrase);
  if (own.length === 0) return false;
  const hits = own.filter((w) => entryStems.has(w.slice(0, 4))).length;
  return hits / own.length >= 0.5;
}

function cleanList(list, entryText) {
  if (!Array.isArray(list)) return [];
  const seen = new Set();
  const out = [];
  for (const item of list) {
    if (typeof item !== 'string') continue;
    let phrase = item.replace(/\s+/g, ' ').trim().replace(/[.!]+$/, '');
    phrase = phrase.charAt(0).toUpperCase() + phrase.slice(1); // "call the bank" -> "Call the bank"
    if (!phrase || phrase.length > MAX_PHRASE_CHARS || ADVICE.test(phrase)) continue;
    if (!isFromHerWords(phrase, entryText)) continue;
    const key = phrase.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(phrase);
    if (out.length === MAX_ITEMS) break;
  }
  return out;
}

export function cleanSort(raw, entryText) {
  let data;
  try {
    data = typeof raw === 'string' ? JSON.parse(raw) : raw;
  } catch {
    return null;
  }
  if (!data || typeof data !== 'object') return null;
  const on_mind = cleanList(data.on_mind, entryText);
  const maybe_do = cleanList(data.maybe_do, entryText);
  let tiny_step = null;
  if (typeof data.tiny_step === 'string') {
    const wanted = data.tiny_step.replace(/\s+/g, ' ').trim().replace(/[.!]+$/, '').toLowerCase();
    tiny_step = maybe_do.find((m) => m.toLowerCase() === wanted) || null; // must be one of maybe_do
  }
  if (data.day === 'good') tiny_step = null; // a good day does not need a step
  return { on_mind, maybe_do, tiny_step };
}

export async function sortEntry(apiKey, text, systemPrompt, { model = SORT_MODEL, timeoutMs = SORT_TIMEOUT_MS, onUsage, onRaw } = {}) {
  try {
    const { content, usage } = await chat(apiKey, {
      model,
      where: 'sort',
      messages: [
        { role: 'system', content: systemPrompt },
        { role: 'user', content: `<entry>\n${text}\n</entry>` },
      ],
      maxTokens: 700,
      extra: { temperature: 0.2, reasoning_effort: 'low', response_format: { type: 'json_object' } },
      signal: AbortSignal.timeout(timeoutMs),
    });
    onUsage?.(usage);
    onRaw?.(content);
    return cleanSort(content, text);
  } catch {
    return null;
  }
}
