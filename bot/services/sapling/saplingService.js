import { getConfig } from '../../config/index.js';
import { logger } from '../../utils/logger.js';
import { integrationStatusStore } from '../monitoring/integrationStatusStore.js';

export class SaplingService {
  constructor(customFetch = null) {
    this.fetchFn = customFetch || globalThis.fetch;
  }

  isConfigured() {
    const cfg = getConfig().sapling;
    return Boolean(cfg.enabled && cfg.apiKey);
  }

  async analyzeText(text) {
    const cfg = getConfig().sapling;
    if (!cfg.enabled) {
      return { ok: false, status: 'disabled', score: null, error: 'Sapling AI detection is disabled in configuration.' };
    }
    if (!cfg.apiKey) {
      return { ok: false, status: 'unconfigured', score: null, error: 'SAPLING_API_KEY is not configured; analysis could not be completed.' };
    }

    const cleaned = String(text || '').trim();
    if (cleaned.length < 30) {
      return { ok: false, status: 'insufficient_text', score: null, error: 'Submitted text is too short for reliable Sapling analysis.' };
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 10000);
    const startedAt = Date.now();

    try {
      const res = await this.fetchFn('https://api.sapling.ai/api/v1/aidetect', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ key: cfg.apiKey, text: cleaned.slice(0, 8000) }),
        signal: controller.signal,
      });
      clearTimeout(timer);
      const latencyMs = Date.now() - startedAt;

      const data = await res.json().catch(() => null);
      if (!res.ok) {
        const msg = data?.msg || data?.error || `Sapling HTTP ${res.status}`;
        logger.warn('Sapling', `Detection failed: ${msg}`);
        integrationStatusStore.record('Sapling AI', { ok: false, latencyMs, error: msg });
        return { ok: false, status: 'error', score: null, error: `Sapling analysis unavailable (${msg}).` };
      }

      if (typeof data?.score !== 'number') {
        integrationStatusStore.record('Sapling AI', { ok: false, latencyMs, error: 'Unexpected Sapling payload' });
        return { ok: false, status: 'error', score: null, error: 'Sapling returned an unexpected response payload.' };
      }

      integrationStatusStore.record('Sapling AI', { ok: true, latencyMs });
      return {
        ok: true,
        status: 'completed',
        score: data.score,
        raw: {
          score: data.score,
          sentence_scores: Array.isArray(data.sentence_scores) ? data.sentence_scores.slice(0, 10) : [],
          note: 'Indicator only — not definitive proof of AI authorship.',
        },
      };
    } catch (err) {
      clearTimeout(timer);
      const latencyMs = Date.now() - startedAt;
      const msg = err?.name === 'AbortError' ? 'Sapling request timed out.' : (err?.message || 'Sapling unreachable.');
      logger.warn('Sapling', msg);
      integrationStatusStore.record('Sapling AI', { ok: false, latencyMs, error: msg });
      return { ok: false, status: 'unavailable', score: null, error: `Sapling unavailable: ${msg}` };
    }
  }
}

export const saplingService = new SaplingService();
