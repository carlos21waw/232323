export function getErlcConfig() {
  const pollIntervalRaw = Number.parseInt(process.env.ERLC_POLL_INTERVAL || '15000', 10);
  const timeoutRaw = Number.parseInt(process.env.ERLC_TIMEOUT || '10000', 10);

  return {
    enabled: String(process.env.ERLC_ENABLED ?? 'true').toLowerCase() !== 'false',
    apiKey: process.env.ERLC_API_KEY?.trim() || '',
    baseUrl: (process.env.ERLC_BASE_URL?.trim() || 'https://api.erlc.gg/v2').replace(/\/+$/, ''),
    pollIntervalMs: Number.isFinite(pollIntervalRaw) && pollIntervalRaw >= 5000 ? pollIntervalRaw : 15000,
    timeoutMs: Number.isFinite(timeoutRaw) && timeoutRaw >= 2000 ? timeoutRaw : 10000,
  };
}
