// Loads .dev.vars for the test scripts. Values are never printed.
import { readFileSync } from 'node:fs';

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

export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
