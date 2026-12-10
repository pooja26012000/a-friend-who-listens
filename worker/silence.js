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
