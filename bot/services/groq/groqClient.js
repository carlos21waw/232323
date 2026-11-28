import { getConfig } from '../../config/index.js';
import { logger } from '../../utils/logger.js';
import { integrationStatusStore } from '../monitoring/integrationStatusStore.js';

export class GroqClient {
  constructor(customFetch = null) {
    this.fetchFn = customFetch || globalThis.fetch;
  }

  isConfigured() {
    const cfg = getConfig().groq;
    return cfg.enabled && Boolean(cfg.apiKey);
  }

  async chatCompletion({ messages, temperature = 0.3, maxTokens = 500, responseFormat = null }) {
    const cfg = getConfig().groq;
    if (!cfg.enabled) {
      return { ok: false, error: 'Groq AI is currently disabled in configuration.' };
    }
    if (!cfg.apiKey) {
      return { ok: false, error: 'GROQ_API_KEY is not configured.' };
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 15000);
    const startedAt = Date.now();

    try {
      const payload = {
        model: cfg.model,
        messages,
        temperature,
        max_tokens: maxTokens,
      };
      if (responseFormat) payload.response_format = responseFormat;

      const res = await this.fetchFn('https://api.groq.com/openai/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${cfg.apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
      clearTimeout(timer);
      const latencyMs = Date.now() - startedAt;
      const data = await res.json().catch(() => null);

      if (!res.ok) {
        const msg = data?.error?.message || `Groq API HTTP ${res.status}`;
        logger.warn('Groq', `Groq API error (${res.status}): ${msg}`);
        integrationStatusStore.record('Groq AI', { ok: false, latencyMs, error: msg });
        return { ok: false, status: res.status, error: msg, latencyMs };
      }

      const content = data?.choices?.[0]?.message?.content?.trim() || '';
      if (!content) {
        integrationStatusStore.record('Groq AI', { ok: false, latencyMs, error: 'Empty response' });
        return { ok: false, status: res.status, error: 'Groq returned an empty response.', latencyMs };
      }
      integrationStatusStore.record('Groq AI', { ok: true, latencyMs });
      return { ok: true, content, latencyMs, usage: data?.usage || null };
    } catch (err) {
      clearTimeout(timer);
      const latencyMs = Date.now() - startedAt;
      const msg = err?.name === 'AbortError' ? 'Groq API request timed out.' : (err?.message || 'Groq request failed.');
      logger.warn('Groq', msg);
      integrationStatusStore.record('Groq AI', { ok: false, latencyMs, error: msg });
      return { ok: false, error: msg, latencyMs };
    }
  }
}

export const groqClient = new GroqClient();
