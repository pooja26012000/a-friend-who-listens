// The only themes the sort may use, and how each one reads on the share page.
// Used by the Worker (guard) and the app (labels). Keep the keys in step with worker/prompts/sort.txt.
export const THEMES = {
  'work or job search': 'Work and job search',
  money: 'Money',
  'family expectations': 'Family expectations',
  relationships: 'Relationships',
  friends: 'Friends',
  loneliness: 'Loneliness',
  sleep: 'Sleep',
  'body and health': 'Body and health',
  'self doubt': 'Self doubt',
  caregiving: 'Caregiving',
  studies: 'Studies',
  'a good day': 'A good day',
  other: 'Other',
};

export const isTheme = (theme) => Object.hasOwn(THEMES, theme);
