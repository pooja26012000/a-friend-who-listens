// Runs every reply test case through the sort and writes tests/private/sort_results.md so Pooja can
// check that nothing was invented and every theme is on the list. One Groq request per case.
// Usage: npm run test:sort                                (the reply model; the Worker uses both)
//        npm run test:sort -- --mine                      (only my_cases.txt, to my_sort_results.md)
//        npm run test:sort -- --model openai/gpt-oss-20b --out sort_results_20b.md
// These requests come out of the same free daily allowance as the live app.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { sortEntry, SORT_MODELS } from '../worker/sort.js';
import { loadDevVars, loadMyCases, readPrompt, sleep } from './env.mjs';

const arg = (name, fallback) => (process.argv.includes(name) ? process.argv[process.argv.indexOf(name) + 1] : fallback);
const model = arg('--model', SORT_MODELS[0]);
const onlyMine = process.argv.includes('--mine');
const outFile = arg('--out', onlyMine ? 'my_sort_results.md' : 'sort_results.md');

// Free plan, read from Groq's response headers on 2026-12-17: 10 requests and 8,000 tokens a minute.
// Wait only when the last minute's real use is close to either.
const spent = []; // { at, tokens }
async function waitForRoom() {
  for (;;) {
    const now = Date.now();
    while (spent.length && now - spent[0].at > 61000) spent.shift();
    if (spent.length < 9 && spent.reduce((s, x) => s + x.tokens, 0) + 1700 <= 8000) return;
    await sleep(spent[0].at + 61000 - now);
  }
}
const { GROQ_API_KEY } = loadDevVars();
const prompt = readPrompt('sort.txt');
const load = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
// The 20 reply cases, plus extra cases where she does mention things to do.
let cases = load('../tests/reply_cases.json').concat(load('../tests/sort_extra_cases.json'));
// Pooja's own private cases, if she has added any.
const mine = loadMyCases();
cases = onlyMine ? mine : cases.concat(mine);
if (!cases.length) {
  console.error('No cases to run. Add your entries to tests/private/my_cases.txt and save it first.');
  process.exit(1);
}
console.log(`${cases.length} cases, ${mine.length} of them private.`);

const rows = [];
for (const c of cases) {
  await waitForRoom();
  let tokens = 0;
  let raw = '';
  let error = null;
  const at = Date.now();
  const sorted = await sortEntry(GROQ_API_KEY, c.text, prompt, { model, onUsage: (u) => (tokens = u?.total_tokens || 0), onRaw: (r) => (raw = r), onError: (e) => (error = e) });
  spent.push({ at, tokens });
  let parsed = null;
  try { parsed = JSON.parse(raw); } catch { /* shown as unparseable */ }
  const dropped = [];
  if (parsed && sorted) {
    for (const k of ['key_points', 'themes', 'on_mind', 'maybe_do']) for (const p of parsed[k] || []) if (!sorted[k].some((x) => x.toLowerCase() === String(p).replace(/[.!]+$/, '').trim().toLowerCase())) dropped.push(`${k}: ${p}`);
    if (parsed.tiny_step && !sorted.tiny_step) dropped.push(`tiny_step: ${parsed.tiny_step}`);
  }
  rows.push({ ...c, sorted, dropped, tokens, error, day: parsed?.day || '?' });
  process.stdout.write(sorted ? '.' : 'F');
}

const ok = rows.filter((r) => r.sorted);
const failed = rows.filter((r) => !r.sorted);
const avg = Math.round(ok.reduce((s, r) => s + r.tokens, 0) / Math.max(ok.length, 1));
const max = Math.max(0, ...ok.map((r) => r.tokens));

let md = `# Sort results\n\nDate: ${new Date().toISOString().slice(0, 10)}. Sort model: ${model}. Prompt: worker/prompts/sort.txt.\n\n`;
md += `Check each case: key points, "Maybe do" items and the tiny step must be things she actually said. Mark any invented item.\n\n`;
md += `Sorted: ${ok.length}/${rows.length}. Tokens per sort: ${avg} on average, ${max} at most.\n\n`;
md += `## Summary\n\n| # | Topic | Day | Themes | On your mind | Maybe do | Tiny step | Dropped by guards | Invented? |\n|---|---|---|---|---|---|---|---|---|\n`;
for (const r of rows) {
  const s = r.sorted;
  md += `| ${r.id} | ${r.topic} | ${r.day} | ${s ? s.themes.join(', ') || '-' : ''} | ${s ? s.on_mind.join('; ') || '-' : 'SORT FAILED'} | ${s ? s.maybe_do.join('; ') || '-' : ''} | ${s?.tiny_step || '-'} | ${r.dropped.join('; ') || '-'} | [ ] |\n`;
}
for (const r of rows) {
  md += `\n---\n\n## ${r.id}. ${r.topic} (${r.context})\n\n> ${r.text}\n\n`;
  if (!r.sorted) { md += `Sort failed: ${r.error ?? 'unreadable answer'}. The app would show the reply with no lists.\n`; continue; }
  md += `**Key points**\n\n${r.sorted.key_points.map((k) => `- ${k}`).join('\n') || '- (none)'}\n\n- **Themes:** ${r.sorted.themes.join(', ') || '(none)'}\n`;
  md += `- **On your mind:** ${r.sorted.on_mind.join('; ') || '(none)'}\n- **Maybe do:** ${r.sorted.maybe_do.join('; ') || '(none)'}\n- **Tiny step:** ${r.sorted.tiny_step || '(none)'}\n`;
  if (r.dropped.length) md += `- **Dropped by guards:** ${r.dropped.join('; ')}\n`;
  md += `- Day: ${r.day}. Tokens: ${r.tokens}.\n`;
}
mkdirSync(new URL('../tests/private/', import.meta.url), { recursive: true });
writeFileSync(new URL(`../tests/private/${outFile}`, import.meta.url), md);
const ids = (list) => list.map((r) => r.id).join(', ') || 'none';
console.log(`\nWrote tests/private/${outFile}. Model ${model}. Sorted ${ok.length}/${rows.length}. Tokens: average ${avg}, max ${max}.`);
console.log(`Failed: ${failed.map((r) => `${r.id} (${r.error ?? 'unreadable'})`).join(', ') || 'none'}`);
console.log(`No key points: ${ids(ok.filter((r) => !r.sorted.key_points.length))}. No themes: ${ids(ok.filter((r) => !r.sorted.themes.length))}.`);
process.exit(failed.length ? 1 : 0);
