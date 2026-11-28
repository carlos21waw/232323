import { erlcApiClient } from './apiClient.js';

export const erlcServerService = {
  async getServerInfo({ fresh = false } = {}) {
    const ttl = fresh ? 0 : 12000;
    const [serverRes, queueRes] = await Promise.all([
      erlcApiClient.request('/server', { cacheTtlMs: ttl }),
      erlcApiClient.request('/server/queue', { cacheTtlMs: ttl }),
    ]);

    if (!serverRes.ok) {
      return { ok: false, error: serverRes.error, status: serverRes.status };
    }

    const s = serverRes.data || {};
    const queueList = queueRes.ok && Array.isArray(queueRes.data) ? queueRes.data : null;

    return {
      ok: true,
      cached: serverRes.cached,
      retrievedAt: serverRes.cachedAt || serverRes.retrievedAt || Date.now(),
      server: {
        name: s.Name || 'Unknown ER:LC Server',
        ownerId: s.OwnerId ?? null,
        coOwnerIds: Array.isArray(s.CoOwnerIds) ? s.CoOwnerIds : [],
        currentPlayers: s.CurrentPlayers ?? 0,
        maxPlayers: s.MaxPlayers ?? 0,
        joinKey: s.JoinKey || null,
        accVerifiedReq: s.AccVerifiedReq || null,
        teamBalance: s.TeamBalance ?? null,
        queueCount: queueList ? queueList.length : null,
      },
    };
  },
};
