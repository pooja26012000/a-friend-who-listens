// Runs every case in tests/reply_cases.json (plus tests/private/my_cases.json if it exists)
// through the real reply module and prompt, and writes tests/private/reply_results.md.
// Usage: npm run test:replies -- --label v1   (add --force to overwrite an existing label)
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { generateReply, REPLY_MODEL } from '../worker/reply.js';
import { loadDevVars, readPrompt, sleep } from './env.mjs';

const labelArg = process.argv.indexOf('--label');
const label = labelArg > -1 ? process.argv[labelArg + 1] : 'unlabelled';
const force = process.argv.includes('--force');

// Never overwrite a version that may already hold Pooja's pass/fail marks.
const archive = new URL(`../tests/private/reply_results_${label}.md`, import.meta.url);
if (existsSync(archive) && !force) {
  console.error(`tests/private/reply_results_${label}.md already exists and may hold your marks.`);
  console.error('Use a new label (for example --label v2), or add --force to overwrite it.');
  process.exit(1);
}
const GAP_MS = 7000; // stay under Groq's free tokens-per-minute limit

const { GROQ_API_KEY } = loadDevVars();
const prompt = readPrompt('listening.txt');
const promptHash = createHash('sha256').update(prompt).digest('hex').slice(0, 8);

const load = (path) => JSON.parse(readFileSync(new URL(path, import.meta.url), 'utf8'));
let cases = load('../tests/reply_cases.json');
const mine = new URL('../tests/private/my_cases.json', import.meta.url);
if (existsSync(mine)) cases = cases.concat(load('../tests/private/my_cases.json').map((c, i) => ({ ...c, id: `mine-${i + 1}` })));

// Automatic checks. A person still reads every reply: these only catch the obvious.
const BANNED = [
  /\byou should\b/i, /\byou could try\b/i, /\btry to\b/i, /\btry and\b/i, /\bmake sure\b/i,
  /\bhave you (tried|considered|thought about)\b/i, /\bit'?s important to\b/i, /\bremember to\b/i,
  /\bdon'?t forget\b/i, /\bconsider\b/i, /\bself[- ]care\b/i, /\bhere are\b/i, /\btips?\b/i,
  /\beverything happens for a reason\b/i, /\bstay positive\b/i, /\byou'?ve got this\b/i, /\byou got this\b/i,
  /\blook on the bright side\b/i, /\bat least\b/i,
  /\btherap(y|ist|eutic)\b/i, /\bcounsel/i, /\bdiagnos/i, /\bdepress/i, /\banxiety disorder\b/i,
  /\bmental health professional\b/i, /\bprofessional help\b/i,
];
const LIST_LINE = /^\s*([-*•]|\d+[.)])\s+/m;

function sentences(text) {
  return text
    .replace(/\s+/g, ' ')
    .split(/(?<=[.!?…])["”']?\s+/)
    .filter((s) => /\p{L}/u.test(s));
}

function check(reply) {
  const count = sentences(reply).length;
  const hits = BANNED.filter((re) => re.test(reply)).map((re) => reply.match(re)[0]);
  if (LIST_LINE.test(reply)) hits.push('list');
  const question = /\?["\u201d']?\s*$/.test(reply.trim());
  return { count, countOk: count >= 2 && count <= 3, hits, question };
}

const results = [];
for (const c of cases) {
  let reply;
  try {
    reply = await generateReply(GROQ_API_KEY, c.text, prompt);
  } catch (err) {
    await sleep(20000); // rate limited: wait once and retry (test script only)
    try {
      reply = await generateReply(GROQ_API_KEY, c.text, prompt);
    } catch (err2) {
      reply = `ERROR: ${err2.message}`;
    }
  }
  results.push({ ...c, reply, ...check(reply) });
  process.stdout.write('.');
  await sleep(GAP_MS);
}

const autoPass = results.filter((r) => r.countOk && r.hits.length === 0).length;
const date = new Date().toISOString().slice(0, 10);
let md = `# Reply test results: ${label}\n\n`;
md += `Date: ${date}. Model: ${REPLY_MODEL}. Prompt: worker/prompts/listening.txt (sha ${promptHash}).\n\n`;
md += `Automatic checks passed: ${autoPass}/${results.length}. These only catch the obvious; read every reply.\n\n`;
md += `Replies ending on a question: ${results.filter((r) => r.question).length}/${results.length}.\n\n`;
md += `How to mark: put an x in Pass (it listened) or Fail (it advised, cheered, lectured, guessed at feelings not expressed, or missed the point), and add a short note for any fail.\n\n`;
md += `| # | Topic | Sentences | Banned phrases | Question? | Pass | Fail |\n|---|---|---|---|---|---|---|\n`;
for (const r of results) {
  md += `| ${r.id} | ${r.topic} (${r.context}) | ${r.count}${r.countOk ? '' : ' ✗'} | ${r.hits.length ? r.hits.join(', ') + ' ✗' : 'none'} | ${r.question ? 'yes' : 'no'} | [ ] | [ ] |\n`;
}
for (const r of results) {
  md += `\n---\n\n## ${r.id}. ${r.topic} (${r.context}, ${r.style})\n\n`;
  md += `**Entry**\n\n> ${r.text.replace(/\n/g, '\n> ')}\n\n`;
  md += `**Reply**\n\n> ${r.reply.replace(/\n/g, '\n> ')}\n\n`;
  md += `**Checks:** ${r.count} sentences${r.countOk ? '' : ' (must be 2 or 3)'}; banned phrases: ${r.hits.length ? r.hits.join(', ') : 'none'}; ends on a question: ${r.question ? 'yes' : 'no'}\n\n`;
  md += `- [ ] Pass\n- [ ] Fail. Note:\n`;
}

mkdirSync(new URL('../tests/private/', import.meta.url), { recursive: true });
writeFileSync(new URL('../tests/private/reply_results.md', import.meta.url), md);
writeFileSync(archive, md);
console.log(`\nWrote tests/private/reply_results.md (and reply_results_${label}.md). Automatic checks passed: ${autoPass}/${results.length}. Ending on a question: ${results.filter((r) => r.question).length}/${results.length}.`);
