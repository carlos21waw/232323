import { getConfig } from '../../config/index.js';
import { isValidHttpUrl } from '../../utils/validators.js';
import { logger } from '../../utils/logger.js';
import { integrationStatusStore } from '../monitoring/integrationStatusStore.js';

export class CookieApiService {
  constructor(customFetch = null) {
    this.fetchFn = customFetch || globalThis.fetch;
  }

  isConfigured() {
    const { url, apiKey } = getConfig().cookieApi;
    return Boolean(isValidHttpUrl(url) && apiKey);
  }

  async uploadTranscript({ ticket, channelId = null, botToken = null }) {
    const cfg = getConfig();
    const { url, apiKey } = cfg.cookieApi;
    const effectiveChannelId = channelId || ticket?.channel_id;
    const effectiveBotToken = botToken || cfg.discord.token;

    if (!isValidHttpUrl(url) || !apiKey) {
      return { ok: false, error: 'COOKIE_API_KEY is not configured.' };
    }
    if (!effectiveChannelId || !/^\d{15,22}$/.test(String(effectiveChannelId))) {
      return { ok: false, error: 'A valid Discord channel ID is required for CookieAPI transcript generation.' };
    }
    if (!effectiveBotToken) {
      return { ok: false, error: 'DISCORD_TOKEN is required by CookieAPI to read channel messages.' };
    }

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    const startedAt = Date.now();

    try {
      const endpoint = `${url.replace(/\/+$/, '')}/api/transcript?channel_id=${encodeURIComponent(String(effectiveChannelId))}`;
      const res = await this.fetchFn(endpoint, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: apiKey,
        },
        body: JSON.stringify({
          bot_token: effectiveBotToken,
        }),
        signal: controller.signal,
      });
      clearTimeout(timer);
      const latencyMs = Date.now() - startedAt;

      const data = await res.json().catch(() => null);
      if (res.status === 429) {
        logger.warn('CookieAPI', 'Rate limit exceeded (HTTP 429).');
        integrationStatusStore.record('CookieAPI', { ok: false, latencyMs, error: 'HTTP 429 rate limited' });
        return { ok: false, status: 429, error: data?.message || 'CookieAPI rate limit exceeded.' };
      }

      if (!res.ok || data?.success === false) {
        const msg = data?.error || data?.message || `CookieAPI HTTP ${res.status}`;
        logger.warn('CookieAPI', `Transcript upload failed: ${msg}`);
        integrationStatusStore.record('CookieAPI', { ok: false, latencyMs, error: msg });
        return { ok: false, status: res.status, error: msg };
      }

      const transcriptUrl = data?.url || data?.transcriptUrl || data?.data?.url || null;
      if (!isValidHttpUrl(transcriptUrl)) {
        integrationStatusStore.record('CookieAPI', { ok: false, latencyMs, error: 'Invalid transcript URL returned' });
        return { ok: false, error: 'CookieAPI did not return a valid transcript URL.' };
      }

      integrationStatusStore.record('CookieAPI', { ok: true, latencyMs });
      return {
        ok: true,
        url: transcriptUrl,
        message: data?.message || 'Transcript created',
      };
    } catch (err) {
      clearTimeout(timer);
      const latencyMs = Date.now() - startedAt;
      const msg = err?.name === 'AbortError' ? 'CookieAPI request timed out.' : (err?.message || 'CookieAPI unreachable.');
      logger.warn('CookieAPI', msg);
      integrationStatusStore.record('CookieAPI', { ok: false, latencyMs, error: msg });
      return { ok: false, error: msg };
    }
  }
}

export const cookieApiService = new CookieApiService();
