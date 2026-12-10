// Runs every reply test case through the sort (and the reply and safety check, to measure tokens)
// and writes tests/private/sort_results.md so Pooja can check nothing was invented.
// Usage: npm run test:sort
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { generateReply, REPLY_MODEL } from '../worker/reply.js';
import { checkConcern, SAFETY_MODEL } from '../worker/safety.js';
import { sortEntry, SORT_MODEL } from '../worker/sort.js';
import { loadDevVars, readPrompt, sleep } from './env.mjs';

const GAP_MS = 9000; // three calls per case: stay under the free tokens-per-minute limits
const { GROQ_API_KEY } = loadDevVars();
const prompts = { listening: readPrompt('listening.txt'), crisis: readPrompt('crisis_check.txt'), sort: readPrompt('sort.txt') };
const load = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
// The 20 reply cases, plus extra cases where she does mention things to do.
const cases = load('../tests/reply_cases.json').concat(load('../tests/sort_extra_cases.json'));

const rows = [];
for (const c of cases) {
  const t = { reply: 0, safety: 0, sort: 0 };
  let raw = '';
  const [, label, sorted] = await Promise.all([
    generateReply(GROQ_API_KEY, c.text, prompts.listening, { onUsage: (u) => (t.reply = u?.total_tokens || 0) }).catch(() => ''),
    checkConcern(GROQ_API_KEY, c.text, prompts.crisis, { onUsage: (u) => (t.safety = u?.total_tokens || 0) }),
    sortEntry(GROQ_API_KEY, c.text, prompts.sort, { onUsage: (u) => (t.sort = u?.total_tokens || 0), onRaw: (r) => (raw = r) }),
  ]);
  let parsed = null;
  try { parsed = JSON.parse(raw); } catch { /* shown as unparseable */ }
  const dropped = [];
  if (parsed && sorted) {
    for (const k of ['on_mind', 'maybe_do']) for (const p of parsed[k] || []) if (!sorted[k].some((x) => x.toLowerCase() === String(p).replace(/[.!]+$/, '').trim().toLowerCase())) dropped.push(`${k}: ${p}`);
    if (parsed.tiny_step && !sorted.tiny_step) dropped.push(`tiny_step: ${parsed.tiny_step}`);
  }
  rows.push({ ...c, label, sorted, dropped, t, day: parsed?.day || '?' });
  process.stdout.write('.');
  await sleep(GAP_MS);
}

const ok = rows.filter((r) => r.t.reply && r.t.safety && r.t.sort);
const avg = (k) => Math.round(ok.reduce((s, r) => s + r.t[k], 0) / Math.max(ok.length, 1));
const max = (k) => Math.max(...ok.map((r) => r.t[k]));
const a = { reply: avg('reply'), safety: avg('safety'), sort: avg('sort') };
const PER_MODEL_TPD = 200000;
const PER_MODEL_RPD = 1000;
const byTokens120 = Math.floor(PER_MODEL_TPD / a.reply);
const byTokens20 = Math.floor(PER_MODEL_TPD / (a.safety + a.sort));
const byRequests20 = Math.floor(PER_MODEL_RPD / 2);
const supported = Math.min(byTokens120, byTokens20, byRequests20, PER_MODEL_RPD);

let md = `# Sort results\n\nDate: ${new Date().toISOString().slice(0, 10)}. Sort model: ${SORT_MODEL}. Prompt: worker/prompts/sort.txt.\n\n`;
md += `Check each case: every "Maybe do" item and the tiny step must be something she actually said. Mark any invented item.\n\n`;
md += `## Token budget (averages over ${ok.length} cases)\n\n| Call | Model | Avg tokens | Max tokens |\n|---|---|---|---|\n`;
md += `| Reply | ${REPLY_MODEL} | ${a.reply} | ${max('reply')} |\n| Safety check | ${SAFETY_MODEL} | ${a.safety} | ${max('safety')} |\n| Sort | ${SORT_MODEL} | ${a.sort} | ${max('sort')} |\n\n`;
md += `Free plan per model: ${PER_MODEL_TPD} tokens and ${PER_MODEL_RPD} requests a day.\n\n`;
md += `- 120b (reply only): about ${byTokens120} entries a day by tokens.\n- 20b (safety + sort): about ${byTokens20} entries a day by tokens, ${byRequests20} by requests.\n- **Supported: about ${supported} entries a day.**\n\n`;
md += `## Summary\n\n| # | Topic | Day | On your mind | Maybe do | Tiny step | Dropped by guards | Invented? |\n|---|---|---|---|---|---|---|---|\n`;
for (const r of rows) {
  const s = r.sorted;
  md += `| ${r.id} | ${r.topic} | ${r.day} | ${s ? s.on_mind.join('; ') || '-' : 'SORT FAILED'} | ${s ? s.maybe_do.join('; ') || '-' : ''} | ${s?.tiny_step || '-'} | ${r.dropped.join('; ') || '-'} | [ ] |\n`;
}
for (const r of rows) {
  md += `\n---\n\n## ${r.id}. ${r.topic} (${r.context})\n\n> ${r.text}\n\n`;
  if (!r.sorted) { md += `Sort failed (the app would show the reply with no lists).\n`; continue; }
  md += `- **On your mind:** ${r.sorted.on_mind.join('; ') || '(none)'}\n- **Maybe do:** ${r.sorted.maybe_do.join('; ') || '(none)'}\n- **Tiny step:** ${r.sorted.tiny_step || '(none)'}\n`;
  if (r.dropped.length) md += `- **Dropped by guards:** ${r.dropped.join('; ')}\n`;
  md += `- Day: ${r.day}. Safety label: ${r.label}. Tokens: reply ${r.t.reply}, safety ${r.t.safety}, sort ${r.t.sort}.\n`;
}
mkdirSync(new URL('../tests/private/', import.meta.url), { recursive: true });
writeFileSync(new URL('../tests/private/sort_results.md', import.meta.url), md);
console.log(`\nWrote tests/private/sort_results.md. Avg tokens: reply ${a.reply}, safety ${a.safety}, sort ${a.sort}. Supported about ${supported} entries a day.`);
