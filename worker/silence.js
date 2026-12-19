// Decides whether a voice transcript is really silence or a phantom phrase.
// Whisper sometimes "hears" words like "Thank you." in a silent or near-silent clip.

// Phrases Whisper is known to invent on silence. Compared after normalising.
const PHANTOMS = new Set([
  'thank you',
  'thank you very much',
  'thanks',
  'thanks for watching',
  'thank you for watching',
  'thanks for listening',
  'thank you for listening',
  'thank you so much for watching',
  'please subscribe',
  'like and subscribe',
  'subscribe',
  'bye',
  'bye bye',
  'goodbye',
  'you',
  'okay',
  'ok',
  'so',
  'hmm',
  'music',
  'silence',
  'subtitles by the amara org community',
]);

const SHORT_CLIP_SECONDS = 30;

function normalise(text) {
  return String(text || '')
    .toLowerCase()
    .replace(/[‘’']/g, '')
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

// The browser only sends clips that were loud enough, so a single real word
// ("Tired.") is something she said and gets a reply.
export function isSilentTranscript(transcript, seconds = 0) {
  const t = normalise(transcript);
  if (!t) return true; // empty, or only punctuation and whitespace
  if (PHANTOMS.has(t) && seconds <= SHORT_CLIP_SECONDS) return true; // known phantom phrase
  if (!t.includes(' ') && [...t].length < 2) return true; // a lone letter like "I" is noise
  return false;
}

// The speech model sometimes picks the wrong language and writes what it heard as made-up words, for
// example English as Icelandic. Nothing after it can be trusted then, the safety check least of all,
// so she is asked to say it again. Only languages the crisis phrase check (shared/crisis.js) covers.
const LANGUAGES = new Set(['english', 'en', 'hindi', 'hi']);
const LEAST_CONFIDENCE = -1;

// Returns why a transcript can't be trusted, or null if it can.
export function unclearSpeech({ language, confidence }) {
  if (language && !LANGUAGES.has(language)) return 'language';
  if (confidence !== null && confidence < LEAST_CONFIDENCE) return 'confidence';
  return null;
}
