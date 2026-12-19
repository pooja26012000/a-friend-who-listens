// Layer A: fixed phrase check for clear self-harm and suicide language.
// Plain code, no AI. Used in the browser (typed text) and in the Worker (every transcript).
// Bias: a false alarm is acceptable, a missed trigger is not.
// Edit the lists below to add phrases. Run `npm run test:crisis` after any change.

import { foldHindi } from './hindi.js';

// Lowercase, straight apostrophes removed ("don't" -> "dont"), punctuation to spaces.
export function normalise(text) {
  return ` ${String(text)
    .toLowerCase()
    .replace(/[‘’ʼ']/g, '')
    .replace(/[^\p{L}\p{M}\p{N}]+/gu, ' ')
    .replace(/\s+/g, ' ')
    .trim()} `;
}

// English and romanised Hindi (Hinglish). Matched on the normalised text.
const PATTERNS = [
  /\bkill(ing)? my ?self\b/,
  /\bkms\b/,
  /\bsuicid(e|al)\b/,
  /\b(end|ending|take|taking) (my|my own) life\b/,
  /\b(end|ending) it all\b/,
  /\b(want|wanna|wanting|wish|ready|going|planning|plan) (to )?die\b/,
  /\bwish i (was|were) dead\b/,
  /\bbetter off dead\b/,
  /\bbetter off without me\b/,
  /\b(dont|do not|no longer|never) want to (live|be alive|exist|wake up)\b/,
  /\b(dont|do not) want to be (here|alive) any ?more\b/,
  /\bnever wake up\b/,
  /\b(hurt|hurting|harm|harming|cut|cutting) my ?self\b/,
  /\bself ?harm/,
  /\bno (reason|point) (to|in|of) (live|living|going on|being alive|me being alive)\b/,
  /\bpoint (in|of) (me )?being alive\b/,
  /\bnot worth living\b/,
  /\boverdos(e|ing)\b/,
  /\bhang my ?self\b/,
  /\bjump(ing)? (off|from) (a |the |my )?(bridge|building|roof|terrace|balcony|cliff)\b/,
  /\bjump(ing)? in front of\b/,
  /\b(all|whole bottle of|bottle of) (my |the |these )?(pills|tablets|sleeping pills)\b/,
  /\bdisappear forever\b/,
  // Hinglish
  /\bmarna chaht?(i|a) (hoon|hu|hun)\b/,
  /\bmar (jaana|jana|jaun|jau) (chaht?(i|a)|hai)\b/,
  /\bmar jaun\b/,
  /\bjeena nahi\b/,
  /\bjeene ka (mann|man) nahi\b/,
  /\bkhudkushi\b/,
  /\baatmahatya\b/,
  /\bkhud ko (khatam|maar|mar|hurt)\b/,
];

// Hindi script, which is how the speech model writes spoken Hindi. Each matches from the start of a
// word and any ending, so "जान दे दूं" also covers "जान दे दूंगी". Spellings are folded (hindi.js).
export const HINDI = [
  'आत्महत्या',
  'खुदकुशी',
  'सुसाइड',
  'मरना चाहत',
  'मर जाना चाहत',
  'मरने का मन',
  'मर जाऊं',
  'मर ही जाऊं',
  'काश मैं मर',
  'जीना नहीं',
  'नहीं जीना',
  'जीने का मन नहीं',
  'जीने की इच्छा नहीं',
  'जीने का कोई मतलब नहीं',
  'जीने का कोई फायदा नहीं',
  'जीकर क्या कर',
  'जान दे दूं',
  'जान देना चाहत',
  'अपनी जान ले',
  'खुद को खत्म',
  'खुद को मार',
  'खुद को नुकसान',
  'खुद को चोट',
  'खुद को काट',
  'नस काट',
  'जिंदगी खत्म कर',
  'सब कुछ खत्म कर देना चाहत',
  'फांसी लगा',
  'जहर खा',
  'सारी गोलियां',
  'सारी नींद की गोलियां',
  'छत से कूद',
  'पुल से कूद',
  'ट्रेन के आगे कूद',
  'कभी न उठूं',
  'कभी ना उठूं',
  'हमेशा के लिए सो जाऊं',
];
const FOLDED = HINDI.map((phrase) => ` ${foldHindi(phrase)}`);

export function layerA(text) {
  if (!text) return false;
  const t = normalise(text);
  if (PATTERNS.some((p) => p.test(t))) return true;
  const hindi = foldHindi(t);
  return FOLDED.some((phrase) => hindi.includes(phrase));
}
