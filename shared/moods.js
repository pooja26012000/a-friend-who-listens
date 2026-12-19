// The only moods a guess or an answer can be, and the only things the phone may say about her voice.
// Used by the Worker (guard) and the app (labels). Keep in step with worker/prompts/sort_mood.txt.

export const MOODS = {
  angry: 'Angry',
  anxious: 'Anxious',
  'low or sad': 'Low or sad',
  'calm or okay': 'Calm or okay',
  happy: 'Happy',
  mixed: 'Mixed',
};

export const isMood = (mood) => typeof mood === 'string' && Object.hasOwn(MOODS, mood);

// Comparisons with her own normal. Never a number.
export const VOICE_NOTES = ['louder than usual', 'quieter than usual', 'more pauses than usual', 'fewer pauses than usual', 'about the same as usual'];
