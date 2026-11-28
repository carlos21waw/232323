import { getErlcConfig } from '../../config/erlc.js';
import { erlcRepo } from '../../database/repositories/erlcRepo.js';
import { logger } from '../../utils/logger.js';

const cache = new Map();
const forbiddenEndpoints = new Set();

export function clearErlcCache() {
  cache.clear();
  forbiddenEndpoints.clear();
}

export class ErlcApiClient {
  constructor(customFetch = null) {
    this.fetchFn = customFetch || globalThis.fetch;
  }

  getConfig() {
    return getErlcConfig();
  }

  isConfigured() {
    const cfg = this.getConfig();
    return cfg.enabled && Boolean(cfg.apiKey);
  }

  async request(endpoint, { method = 'GET', body = null, cacheTtlMs = 10000, allowRetry = true } = {}) {
    const cfg = this.getConfig();

    if (!cfg.enabled) {
      return { ok: false, status: 0, error: 'ER:LC integration is currently disabled in configuration.', unavailable: true, cached: false };
    }
    if (!cfg.apiKey) {
      return { ok: false, status: 0, error: 'ERLC_API_KEY is not configured in environment variables.', unavailable: true, cached: false };
    }

    const cleanEndpoint = endpoint.startsWith('/') ? endpoint : `/${endpoint}`;
    const cacheKey = `${method}:${cleanEndpoint}`;

    if (method === 'GET' && forbiddenEndpoints.has(cleanEndpoint)) {
      return {
        ok: false,
        status: 403,
        error: `Access denied (403 Forbidden) previously returned for ${cleanEndpoint}. Refusing repeated retries until restart or key update.`,
        endpoint: cleanEndpoint,
        cached: false,
      };
    }

    if (method === 'GET' && cacheTtlMs > 0) {
      const cached = cache.get(cacheKey);
      if (cached && cached.expiresAt > Date.now()) {
        return { ...cached.result, cached: true, cachedAt: cached.cachedAt };
      }
    }

    const url = `${cfg.baseUrl}${cleanEndpoint}`;
    const maxAttempts = method === 'GET' && allowRetry ? 3 : 1;

    for (let attempt = 1; attempt <= maxAttempts; attempt++) {
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), cfg.timeoutMs);
      const startedAt = Date.now();

      try {
        const headers = {
          'Server-Key': cfg.apiKey,
          'Accept': 'application/json',
        };
        const init = { method, headers, signal: controller.signal };
        if (body !== null) {
          headers['Content-Type'] = 'application/json';
          init.body = JSON.stringify(body);
        }

        const res = await this.fetchFn(url, init);
        const latencyMs = Date.now() - startedAt;
        clearTimeout(timer);

        const rateRemaining = res.headers?.get?.('x-ratelimit-remaining') ?? null;
        const rateReset = res.headers?.get?.('x-ratelimit-reset') ?? null;

        let parsedData = null;
        const rawText = await res.text();
        if (rawText) {
          try {
            parsedData = JSON.parse(rawText);
          } catch {
            parsedData = rawText;
          }
        }

        if (res.ok) {
          this.safeRecordStatus({
            endpoint: cleanEndpoint,
            status: res.status,
            ok: true,
            latencyMs,
            rateRemaining: rateRemaining !== null ? Number(rateRemaining) : null,
            rateReset: rateReset !== null ? Number(rateReset) : null,
          });
          const result = { ok: true, status: res.status, data: parsedData, latencyMs, cached: false, retrievedAt: Date.now() };
          if (method === 'GET' && cacheTtlMs > 0) {
            cache.set(cacheKey, { result, cachedAt: Date.now(), expiresAt: Date.now() + cacheTtlMs });
          }
          return result;
        }

        const apiError = typeof parsedData === 'object' && parsedData?.message
          ? parsedData.message
          : (typeof parsedData === 'string' && parsedData ? parsedData.slice(0, 200) : `HTTP ${res.status}`);

        this.safeRecordStatus({
          endpoint: cleanEndpoint,
          status: res.status,
          ok: false,
          error: apiError,
          latencyMs,
          rateRemaining: rateRemaining !== null ? Number(rateRemaining) : null,
          rateReset: rateReset !== null ? Number(rateReset) : null,
        });

        if (res.status === 403) {
          forbiddenEndpoints.add(cleanEndpoint);
          logger.warn('ERLC', `403 Forbidden on ${cleanEndpoint}: ${apiError}`);
          return {
            ok: false,
            status: 403,
            endpoint: cleanEndpoint,
            error: `403 Forbidden on ${cleanEndpoint}: ${apiError}`,
            cached: false,
          };
        }

        if (res.status === 401 || res.status === 400 || res.status === 404) {
          return {
            ok: false,
            status: res.status,
            endpoint: cleanEndpoint,
            error: `ER:LC API returned HTTP ${res.status} (${cleanEndpoint}): ${apiError}`,
            cached: false,
          };
        }

        if (res.status === 429) {
          const retryAfterHeader = res.headers?.get?.('retry-after');
          const retrySec = retryAfterHeader ? Number.parseFloat(retryAfterHeader) : 2 * attempt;
          if (attempt < maxAttempts) {
            await new Promise((r) => setTimeout(r, Math.min(10000, (Number.isFinite(retrySec) ? retrySec : 2) * 1000)));
            continue;
          }
          return {
            ok: false,
            status: 429,
            endpoint: cleanEndpoint,
            error: `ER:LC API rate-limited (429) on ${cleanEndpoint}. Please wait before retrying.`,
            cached: false,
          };
        }

        if (res.status >= 500 && attempt < maxAttempts) {
          await new Promise((r) => setTimeout(r, 500 * attempt));
          continue;
        }

        return {
          ok: false,
          status: res.status,
          endpoint: cleanEndpoint,
          error: `ER:LC API error HTTP ${res.status} on ${cleanEndpoint}: ${apiError}`,
          cached: false,
        };
      } catch (err) {
        clearTimeout(timer);
        const isTimeout = err?.name === 'AbortError';
        const errMsg = isTimeout ? `Request timed out after ${cfg.timeoutMs}ms` : (err?.message || 'Network error');
        this.safeRecordStatus({
          endpoint: cleanEndpoint,
          status: isTimeout ? 408 : 0,
          ok: false,
          error: errMsg,
          latencyMs: Date.now() - startedAt,
        });

        if (attempt < maxAttempts) {
          await new Promise((r) => setTimeout(r, 500 * attempt));
          continue;
        }
        return {
          ok: false,
          status: isTimeout ? 408 : 0,
          endpoint: cleanEndpoint,
          error: `ER:LC API unreachable (${cleanEndpoint}): ${errMsg}`,
          cached: false,
        };
      }
    }

    return { ok: false, status: 0, error: 'ER:LC API request failed after retries.', cached: false };
  }

  safeRecordStatus(statusObj) {
    try {
      erlcRepo.recordApiStatus(statusObj);
    } catch {
      // Allow testing without initialized DB if needed
    }
  }
}

export const erlcApiClient = new ErlcApiClient();
