import { erlcApiClient } from './apiClient.js';

export const erlcPlayerService = {
  async getPlayers({ fresh = false } = {}) {
    const res = await erlcApiClient.request('/server/players', { cacheTtlMs: fresh ? 0 : 10000 });
    if (!res.ok) {
      return { ok: false, error: res.error, status: res.status };
    }
    const list = Array.isArray(res.data) ? res.data : [];
    const players = list.map((p) => {
      const [username, idPart] = String(p.Player || '').split(':');
      return {
        raw: p.Player || 'Unknown',
        username: username || 'Unknown',
        robloxId: idPart || null,
        team: p.Team || 'Civilian',
        permission: p.Permission || 'Normal',
        callsign: p.Callsign || null,
      };
    });

    return {
      ok: true,
      cached: res.cached,
      retrievedAt: res.cachedAt || res.retrievedAt || Date.now(),
      players,
    };
  },

  async getOnlineStaff({ fresh = false } = {}) {
    const res = await this.getPlayers({ fresh });
    if (!res.ok) return res;
    const staffPerms = new Set(['Server Moderator', 'Server Administrator', 'Server Owner', 'Server Co-Owner']);
    const staff = res.players.filter((p) => staffPerms.has(p.permission) || (p.permission && p.permission !== 'Normal'));
    return {
      ...res,
      staff,
    };
  },
};
