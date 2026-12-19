// Hindi has several correct spellings for the same word (हूँ / हूं, ज़िंदगी / जिन्दगी), and the speech
// model mixes them. This folds them into one, so text can be compared. For matching only, never shown.
export function foldHindi(text) {
  return String(text)
    .normalize('NFD')
    .replace(/[\u093C\u0901\u0902\u200C\u200D]/g, '') // nukta, chandrabindu, anusvara, joiners
    .replace(/न्द/g, 'द')
    .replace(/ई/g, 'इ')
    .replace(/ऊ/g, 'उ')
    .replace(/खतम/g, 'खत्म');
}
