// How she sounded, measured on her phone from the recording just before it is sent. Plain maths, no
// AI, no library. The numbers and her normal never leave the phone: only compare() results do.
//
// Two signals: how loud she was, and how much of the time she paused. Pitch and pace were tried and
// dropped, because ordinary talking moves them too much to trust (DECISION_LOG.md, Phase 5c).

const RATE = 8000; // plenty for loudness and pauses
const WINDOW = 160; // 20 ms
const HOP = 80; // 10 ms
const PAUSE_FRAMES = 25; // a gap of 250 ms or more is a pause, shorter ones are part of speaking
const SILENCE_DB = -60; // a recording this quiet throughout has no speech in it
const MIN_SPEECH_SECONDS = 2; // less than this says nothing reliable

export const LEARNING_ENTRIES = 5; // her first voice entries only teach the app her normal
const MEMORY = 20; // after this many, newer entries count a little more than old ones
const SPREADS = 1.5; // how far beyond her everyday ups and downs counts as different
const LEAST = { loudness: 4, pauses: 0.12 }; // never call less than this a difference (dB, share of time)

const at = (ordered, share) => ordered[Math.min(ordered.length - 1, Math.floor(share * ordered.length))];

// Average neighbours down to 8,000 samples a second.
function downsample(samples, rate) {
  const step = rate / RATE;
  const out = new Float32Array(Math.floor(samples.length / step));
  for (let i = 0; i < out.length; i++) {
    const from = Math.floor(i * step);
    const to = Math.max(from + 1, Math.floor((i + 1) * step));
    let sum = 0;
    for (let j = from; j < to; j++) sum += samples[j];
    out[i] = sum / (to - from);
  }
  return out;
}

// Returns { loudness (dB), pauses (0 to 1, share of the time) }, or null if there is too little speech.
export function measureVoice(samples, sampleRate) {
  const x = downsample(samples, sampleRate);
  const db = new Float64Array(Math.max(0, Math.floor((x.length - WINDOW) / HOP) + 1));
  for (let f = 0; f < db.length; f++) {
    let sum = 0;
    for (let i = f * HOP; i < f * HOP + WINDOW; i++) sum += x[i] * x[i];
    db[f] = 10 * Math.log10(sum / WINDOW + 1e-10);
  }
  if (!db.length) return null;

  // Speech is whatever is clearly above the room and not far below her loudest moments.
  const ordered = Float64Array.from(db).sort();
  const top = at(ordered, 0.95);
  const room = at(ordered, 0.1);
  if (top < SILENCE_DB) return null;
  const limit = Math.max(top - 25, Math.min(room + 6, top - 15));
  const first = db.findIndex((v) => v > limit);
  const last = db.findLastIndex((v) => v > limit);
  if (first < 0) return null;

  let paused = 0;
  let gap = 0;
  for (let f = first; f <= last; f++) {
    if (db[f] > limit) {
      if (gap >= PAUSE_FRAMES) paused += gap;
      gap = 0;
    } else gap++;
  }
  const span = last - first + 1;
  if (((span - paused) * HOP) / RATE < MIN_SPEECH_SECONDS) return null;
  return { loudness: at(db.filter((v) => v > limit).sort(), 0.5), pauses: paused / span };
}

// Measures a recording. Any problem returns null: the entry goes ahead with words only.
export async function measureRecording(blob) {
  try {
    const Offline = window.OfflineAudioContext || window.webkitOfflineAudioContext;
    const tooSlow = new Promise((_, reject) => setTimeout(() => reject(new Error('slow')), 5000));
    const decode = async () => new Offline(1, 1, 16000).decodeAudioData(await blob.arrayBuffer());
    const audio = await Promise.race([decode(), tooSlow]);
    return measureVoice(audio.getChannelData(0), audio.sampleRate);
  } catch {
    return null;
  }
}

// ---------- Her normal: kept only on this phone ----------
// { n, loudness: { mean, spread }, pauses: { mean, spread } }

export function learn(normal, measured) {
  if (!measured) return normal;
  const n = (normal?.n || 0) + 1;
  const weight = 1 / Math.min(n, MEMORY);
  const next = { n };
  for (const key of ['loudness', 'pauses']) {
    const old = normal?.[key] || { mean: measured[key], spread: 0 };
    next[key] = {
      mean: old.mean + weight * (measured[key] - old.mean),
      spread: old.spread + weight * (Math.abs(measured[key] - old.mean) - old.spread),
    };
  }
  return next;
}

export const stillLearning = (normal) => (normal?.n || 0) < LEARNING_ENTRIES;

// The only thing about her voice that leaves the phone: a few fixed phrases from shared/moods.js.
// Null while still learning, or when the recording couldn't be measured.
export function compare(normal, measured) {
  if (!measured || stillLearning(normal)) return null;
  const difference = (key) => {
    const d = measured[key] - normal[key].mean;
    return Math.abs(d) >= Math.max(LEAST[key], SPREADS * normal[key].spread) ? Math.sign(d) : 0;
  };
  const notes = [];
  const loudness = difference('loudness');
  const pauses = difference('pauses');
  if (loudness) notes.push(loudness > 0 ? 'louder than usual' : 'quieter than usual');
  if (pauses) notes.push(pauses > 0 ? 'more pauses than usual' : 'fewer pauses than usual');
  return notes.length ? notes : ['about the same as usual'];
}
