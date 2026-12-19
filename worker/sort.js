// Feelings and tasks sort: one JSON-only call after the reply.
// Returns { key_points: [], themes: [], on_mind: [], maybe_do: [], tiny_step: string|null },
// or null if the call fails.
// The model also labels the day good, hard or mixed; on a good day code removes the step.
// Code-level guards make sure nothing is invented: every phrase must share words with her entry,
// the tiny step must be one of the maybe_do items, and themes come only from shared/themes.js.

import { chat } from './groq.js';
import { REPLY_MODEL } from './reply.js';
import { SAFETY_MODEL } from './safety.js';
import { foldHindi } from '../shared/hindi.js';
import { MOODS, isMood } from '../shared/moods.js';
import { THEMES, isTheme } from '../shared/themes.js';

// The sort has no model of its own: each one goes to whichever of these has more requests left today
// (free plan: 100 a day each). Every extra call per entry lowers how many entries a day fit, so
// anything new about an entry, such as the mood guesses, belongs in this one call.
export const SORT_MODELS = [REPLY_MODEL, SAFETY_MODEL];
export const SORT_TIMEOUT_MS = 8000;

// Groq's strict structured output: always valid JSON, and themes only from our list.
const strings = { type: 'array', items: { type: 'string' } };
const properties = {
  day: { type: 'string', enum: ['good', 'hard', 'mixed'] },
  key_points: strings,
  themes: { type: 'array', items: { type: 'string', enum: Object.keys(THEMES) } },
  on_mind: strings,
  maybe_do: strings,
  tiny_step: { type: ['string', 'null'] },
};
// Only when she has turned on "Notice how I sound" and this is a voice entry.
const mood = { type: 'string', enum: Object.keys(MOODS) };
const moodProperties = { ...properties, mood_from_words: mood, mood_from_words_and_voice: mood };

const responseFormat = (fields) => ({
  type: 'json_schema',
  json_schema: {
    name: 'sort',
    strict: true,
    schema: { type: 'object', properties: fields, required: Object.keys(fields), additionalProperties: false },
  },
});

const MAX_ITEMS = 3;
const MAX_PHRASE_CHARS = 60;
const MAX_KEY_POINTS = 5;
const MAX_KEY_POINT_CHARS = 140;
const MAX_THEMES = 3;
const STOP = new Set(
  'a an the and or but to of in on at for with about from into my me i im ive id you your it its is are was were be been being am do did does done have has had this that these those so just really very more some any one all not no get got go going want need feel feeling felt like still again today tonight'.split(' ')
);
// Common Hindi words that say nothing about what she meant, so sharing only these proves nothing.
const STOP_HINDI = new Set(
  foldHindi('और मैं मुझे मेरा मेरी मेरे हूँ है हैं था थी थे हो रहा रही रहे गया गई गए नहीं बहुत थोड़ा थोड़ी कुछ क्या कि की का के को से में पर भी ही तो यह वह ये वो इस उस आज अब फिर लग लगा करना करने करती करता किया कर एक सब अपने अपनी अपना लिए साथ').split(' ')
);
const ADVICE = /\b(should|try|make sure|remember|consider|maybe you|you could|self[- ]care)\b/i;

function words(text) {
  return foldHindi(text || '')
    .toLowerCase()
    .replace(/[‘’']/g, '')
    .split(/[^\p{L}\p{M}\p{N}]+/u) // \p{M} keeps Hindi vowel signs inside their word
    .filter((w) => !STOP.has(w) && !STOP_HINDI.has(w) && w.length >= (/\p{Script=Devanagari}/u.test(w) ? 2 : 3));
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

function cleanList(list, entryText, { maxItems = MAX_ITEMS, maxChars = MAX_PHRASE_CHARS } = {}) {
  if (!Array.isArray(list)) return [];
  const seen = new Set();
  const out = [];
  for (const item of list) {
    if (typeof item !== 'string') continue;
    let phrase = item.replace(/\s+/g, ' ').trim().replace(/[.!।]+$/, '');
    phrase = phrase.charAt(0).toUpperCase() + phrase.slice(1); // "call the bank" -> "Call the bank"
    if (!phrase || phrase.length > maxChars || ADVICE.test(phrase)) continue;
    if (!isFromHerWords(phrase, entryText)) continue;
    const key = phrase.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(phrase);
    if (out.length === maxItems) break;
  }
  return out;
}

function cleanThemes(list) {
  if (!Array.isArray(list)) return [];
  const known = list.filter((t) => typeof t === 'string').map((t) => t.trim().toLowerCase()).filter(isTheme);
  return [...new Set(known)].slice(0, MAX_THEMES);
}

// Without voice notes there is nothing to add to the words, so both guesses are the same.
function cleanMoods(data, voice) {
  const words = isMood(data.mood_from_words) ? data.mood_from_words : null;
  const both = voice ? data.mood_from_words_and_voice : words;
  return words && isMood(both) ? { mood_from_words: words, mood_from_words_and_voice: both } : {};
}

// `moods` is undefined when no mood was asked for, otherwise { voice: [notes] or null }.
export function cleanSort(raw, entryText, moods) {
  let data;
  try {
    data = typeof raw === 'string' ? JSON.parse(raw) : raw;
  } catch {
    return null;
  }
  if (!data || typeof data !== 'object') return null;
  const key_points = cleanList(data.key_points, entryText, { maxItems: MAX_KEY_POINTS, maxChars: MAX_KEY_POINT_CHARS });
  const themes = cleanThemes(data.themes);
  const on_mind = cleanList(data.on_mind, entryText);
  const maybe_do = cleanList(data.maybe_do, entryText);
  let tiny_step = null;
  if (typeof data.tiny_step === 'string') {
    const wanted = data.tiny_step.replace(/\s+/g, ' ').trim().replace(/[.!।]+$/, '').toLowerCase();
    tiny_step = maybe_do.find((m) => m.toLowerCase() === wanted) || null; // must be one of maybe_do
  }
  if (data.day === 'good') tiny_step = null; // a good day does not need a step
  return { key_points, themes, on_mind, maybe_do, tiny_step, ...(moods ? cleanMoods(data, moods.voice) : {}) };
}

// `moods`: { prompt, voice } to also ask for the mood guesses.
export async function sortEntry(apiKey, text, systemPrompt, { model = SORT_MODELS[0], moods, timeoutMs = SORT_TIMEOUT_MS, onUsage, onRaw, onError } = {}) {
  try {
    const { content, usage } = await chat(apiKey, {
      model,
      where: 'sort',
      messages: [
        { role: 'system', content: moods ? systemPrompt + moods.prompt : systemPrompt },
        { role: 'user', content: `<entry>\n${text}\n</entry>${moods?.voice ? `\n<voice>${moods.voice.join(', ')}</voice>` : ''}` },
      ],
      maxTokens: 1000,
      extra: { temperature: 0.2, reasoning_effort: model.startsWith('qwen/') ? 'none' : 'low', response_format: model.startsWith('qwen/') ? { type: 'json_object' } : responseFormat(moods ? moodProperties : properties) },
      signal: AbortSignal.timeout(timeoutMs),
    });
    onUsage?.(usage);
    onRaw?.(content);
    return cleanSort(content, text, moods);
  } catch (err) {
    onError?.(err?.status ?? err?.name); // a status code or error name, never content
    return null;
  }
}

// `left` is { [model]: requests left today }, read from this entry's reply and safety check.
// Ties go to the reply model, to keep room for the safety check. If the chosen model turns out to be
// used up (429), try the other one once. Never more than that.
export async function sortWhereThereIsRoom(apiKey, text, systemPrompt, left, { moods, onError } = {}) {
  const [first, second] = [...SORT_MODELS].sort((a, b) => (left[b] || 0) - (left[a] || 0));
  let error = null;
  const run = (model) => sortEntry(apiKey, text, systemPrompt, { model, moods, onError: (e) => (error = e) });
  let sorted = await run(first);
  if (!sorted && error === 429) sorted = await run(second);
  if (!sorted) onError?.(error ?? 'unreadable_answer');
  return sorted;
}
