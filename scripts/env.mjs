// Loads .dev.vars for the test scripts. Values are never printed.
import { existsSync, readFileSync } from 'node:fs';

export function loadDevVars() {
  const vars = {};
  for (const line of readFileSync(new URL('../.dev.vars', import.meta.url), 'utf8').split('\n')) {
    const m = line.match(/^([A-Z_]+)=(.*)$/);
    if (m) vars[m[1]] = m[2].trim();
  }
  if (!vars.GROQ_API_KEY) throw new Error('GROQ_API_KEY missing from .dev.vars');
  return vars;
}

export function readPrompt(name) {
  return readFileSync(new URL(`../worker/prompts/${name}`, import.meta.url), 'utf8');
}

// Plain text entries: separated by a line of ---. Lines starting with # are notes and are ignored.
export function parseEntries(text) {
  return text
    .split('\n')
    .filter((line) => !line.startsWith('#'))
    .join('\n')
    .split(/^\s*-{3,}\s*$/m)
    .map((entry) => entry.trim())
    .filter(Boolean)
    .map((entry) => ({ text: entry }));
}

// Pooja's own private cases, from my_cases.txt (easiest) and my_cases.json, if they exist.
export function loadMyCases() {
  const read = (name) => {
    const file = new URL(`../tests/private/${name}`, import.meta.url);
    return existsSync(file) ? readFileSync(file, 'utf8') : null;
  };
  const txt = read('my_cases.txt');
  const json = read('my_cases.json');
  return [...(txt ? parseEntries(txt) : []), ...(json ? JSON.parse(json) : [])].map((c, i) => ({
    topic: 'My case',
    context: 'private',
    style: 'mine',
    ...c,
    id: `mine-${i + 1}`,
  }));
}

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
