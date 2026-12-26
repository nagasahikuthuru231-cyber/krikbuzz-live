import { getAIProvider } from './provider.js';

// Local rules run first and always apply. The AI check adds coverage but never removes a local block.
const PATTERNS = [
  /\b(i will|gonna|going to)\s+(kill|hurt|find|beat)\s+(you|him|her|them)\b/i,
  /\bkill\s+yourself\b/i,
  /\b(f+u+c+k+|b+i+t+c+h|c+u+n+t)\b/i,
  /\b(go back to (pakistan|india)|you people are (trash|vermin))\b/i,
];

const SYSTEM =
  'You are a content moderator for a cricket fan chat. Reply with exactly one word: BLOCK if the message is ' +
  'abusive, hateful, threatening or sexually inappropriate; otherwise reply SAFE.';

export function localModerate(text) {
  return { flagged: PATTERNS.some((p) => p.test(text)), source: 'local' };
}

export async function moderateMessage(text, provider = getAIProvider()) {
  const local = localModerate(text);
  if (local.flagged) return local;
  if (!provider.enabled) return { flagged: false, source: 'local' };
  try {
    const out = await provider.complete({ system: SYSTEM, user: text, maxTokens: 5 });
    return { flagged: Boolean(out && /BLOCK/i.test(out)), source: 'ai' };
  } catch (err) {
    console.warn('[moderation] AI unavailable, local filter only:', err.message);
    return { flagged: false, source: 'local-fallback' };
  }
}
