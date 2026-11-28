import { redactSecrets } from '../../utils/redact.js';

const integrationStatusMap = new Map();

export const integrationStatusStore = {
  record(name, { ok, latencyMs = null, error = null, unconfigured = false }) {
    const prev = integrationStatusMap.get(name) || {};
    const now = Date.now();
    const status = unconfigured ? 'UNKNOWN' : ok ? 'HEALTHY' : 'DEGRADED';
    integrationStatusMap.set(name, {
      status,
      latencyMs: latencyMs ?? prev.latencyMs ?? null,
      lastCheckedAt: now,
      lastSuccessAt: ok ? now : (prev.lastSuccessAt ?? null),
      error: ok ? null : (error ? redactSecrets(String(error)) : prev.error || null),
    });
  },

  get(name) {
    return integrationStatusMap.get(name) || null;
  },

  clear() {
    integrationStatusMap.clear();
  },
};
