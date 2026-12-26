// Provider abstraction. Every provider speaks the OpenAI chat-completions shape,
// so switching vendors is a config change, not a code change.
import { env } from '../config/env.js';

const PRESETS = {
  groq: { baseUrl: 'https://api.groq.com/openai/v1', model: 'llama-3.1-8b-instant' },
  openrouter: { baseUrl: 'https://openrouter.ai/api/v1', model: 'meta-llama/llama-3.1-8b-instruct:free' },
  gemini: { baseUrl: 'https://generativelanguage.googleapis.com/v1beta/openai', model: 'gemini-1.5-flash' },
};

export class FallbackProvider {
  get name() { return 'fallback'; }
  get enabled() { return false; }
  async complete() { return null; }
}

export class OpenAICompatibleProvider {
  constructor({ name, baseUrl, apiKey, model, timeoutMs }) {
    Object.assign(this, { name, baseUrl, apiKey, model, timeoutMs });
  }

  get enabled() { return true; }

  async complete({ system, user, maxTokens = 120 }) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    try {
      const res = await fetch(`${this.baseUrl}/chat/completions`, {
        method: 'POST',
        signal: controller.signal,
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${this.apiKey}` },
        body: JSON.stringify({
          model: this.model,
          temperature: 0.3,
          max_tokens: maxTokens,
          messages: [
            { role: 'system', content: system },
            { role: 'user', content: user },
          ],
        }),
      });
      if (!res.ok) throw new Error(`AI provider responded ${res.status}`);
      const data = await res.json();
      return data.choices?.[0]?.message?.content?.trim() ?? null;
    } finally {
      clearTimeout(timer);
    }
  }
}

let instance = null;

export function getAIProvider() {
  if (instance) return instance;
  const preset = PRESETS[env.aiProvider];
  instance = preset && env.aiApiKey
    ? new OpenAICompatibleProvider({
        name: env.aiProvider,
        baseUrl: preset.baseUrl,
        apiKey: env.aiApiKey,
        model: env.aiModel || preset.model,
        timeoutMs: env.aiTimeoutMs,
      })
    : new FallbackProvider();
  return instance;
}
