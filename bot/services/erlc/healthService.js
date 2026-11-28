import { erlcRepo } from '../../database/repositories/erlcRepo.js';
import { getErlcConfig } from '../../config/erlc.js';

export const erlcHealthService = {
  getSummary() {
    const cfg = getErlcConfig();
    const statuses = erlcRepo.getAllApiStatuses();
    return {
      enabled: cfg.enabled,
      configured: Boolean(cfg.apiKey),
      pollIntervalMs: cfg.pollIntervalMs,
      timeoutMs: cfg.timeoutMs,
      endpoints: statuses,
    };
  },
};
