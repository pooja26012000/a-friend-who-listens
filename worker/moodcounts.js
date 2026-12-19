// Pilot counts for the mood question. The phone says only what happened, never which mood.
// Does the voice help? Compare `yes` (words and voice) with `words_matched` (words only).

import { codeHash } from './access.js';

const COLUMNS = new Set(['shown', 'yes', 'changed', 'skipped']);

export async function countMood(env, code, result, wordsMatched) {
  if (!COLUMNS.has(result)) return;
  const matched = ['yes', 'changed'].includes(result) && wordsMatched === true ? 1 : 0;
  // `result` is one of the fixed names above, so it is safe in the SQL.
  await env.DB.prepare(
    `INSERT INTO mood_counts (code_hash, ${result}, words_matched) VALUES (?1, 1, ?2) ` +
      `ON CONFLICT (code_hash) DO UPDATE SET ${result} = ${result} + 1, words_matched = words_matched + ?2`
  )
    .bind(await codeHash(code), matched)
    .run();
}
