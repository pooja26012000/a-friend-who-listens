// The listening reply. Kept in its own module so it can later become a tool or agent.
// Input: what she said (plain text). Output: a short listening reply (plain text).

import { chat } from './groq.js';
import listeningPrompt from './prompts/listening.txt';

// Production model on Groq's free plan. See DECISION_LOG.md for why.
export const REPLY_MODEL = 'openai/gpt-oss-120b';

export async function generateReply(apiKey, text) {
  return chat(apiKey, {
    model: REPLY_MODEL,
    messages: [
      { role: 'system', content: listeningPrompt },
      { role: 'user', content: text },
    ],
    // gpt-oss is a reasoning model: thinking tokens count toward this cap,
    // so leave room for them while keeping the visible reply short.
    maxTokens: 600,
    extra: { temperature: 0.7, reasoning_effort: 'low' },
  });
}
