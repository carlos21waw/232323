import { getConfig } from '../../config/index.js';
import { integrationStatusStore } from '../monitoring/integrationStatusStore.js';

export const robloxService = {
  async getUserByUsername(username) {
    const clean = String(username || '').trim();
    if (!clean) return { ok: false, error: 'Roblox username is required.' };
    try {
      const res = await fetch('https://users.roblox.com/v1/usernames/users', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ usernames: [clean], excludeBannedUsers: false }),
      });
      const data = await res.json();
      const user = data?.data?.[0];
      if (!user) return { ok: false, error: `Roblox user "${clean}" not found.` };
      return this.getUserById(user.id);
    } catch (err) {
      integrationStatusStore.record('Roblox Open API', { ok: false, error: err.message });
      return { ok: false, error: `Roblox API error: ${err.message}` };
    }
  },

  async getUserById(robloxId) {
    const startedAt = Date.now();
    try {
      const [profileRes, thumbRes] = await Promise.all([
        fetch(`https://users.roblox.com/v1/users/${encodeURIComponent(robloxId)}`),
        fetch(`https://thumbnails.roblox.com/v1/users/avatar-headshot?userIds=${encodeURIComponent(robloxId)}&size=150x150&format=Png&isCircular=false`),
      ]);
      const latencyMs = Date.now() - startedAt;
      if (!profileRes.ok) {
        integrationStatusStore.record('Roblox Open API', { ok: false, latencyMs, error: `HTTP ${profileRes.status}` });
        return { ok: false, error: `Roblox user ID ${robloxId} could not be retrieved (HTTP ${profileRes.status}).` };
      }
      integrationStatusStore.record('Roblox Open API', { ok: true, latencyMs });
      const profile = await profileRes.json();
      const thumbJson = await thumbRes.json().catch(() => null);
      const avatarUrl = thumbJson?.data?.[0]?.imageUrl || null;

      let groupRank = null;
      const groupId = getConfig().roblox.groupId;
      if (groupId) {
        const rolesRes = await fetch(`https://groups.roblox.com/v2/users/${encodeURIComponent(robloxId)}/groups/roles`).catch(() => null);
        if (rolesRes?.ok) {
          const rolesData = await rolesRes.json().catch(() => null);
          const match = rolesData?.data?.find((g) => String(g.group?.id) === String(groupId));
          if (match) {
            groupRank = {
              groupName: match.group.name,
              roleName: match.role.name,
              rank: match.role.rank,
            };
          }
        }
      }

      return {
        ok: true,
        user: {
          id: String(profile.id),
          username: profile.name,
          displayName: profile.displayName,
          description: profile.description || '',
          created: profile.created,
          isBanned: Boolean(profile.isBanned),
          avatarUrl,
          groupRank,
        },
      };
    } catch (err) {
      return { ok: false, error: `Roblox API unreachable: ${err.message}` };
    }
  },

  async listGroupJoinRequests() {
    const { groupId, openCloudKey } = getConfig().roblox;
    if (!groupId) return { ok: false, error: 'ROBLOX_GROUP_ID is not configured.' };
    if (!openCloudKey) return { ok: false, error: 'ROBLOX_OPEN_CLOUD_KEY is required to list or accept Roblox group join requests.' };

    try {
      const res = await fetch(`https://apis.roblox.com/cloud/v2/groups/${encodeURIComponent(groupId)}/join-requests?maxPageSize=25`, {
        headers: { 'x-api-key': openCloudKey },
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        return { ok: false, error: data?.message || `Roblox Open Cloud returned HTTP ${res.status}.` };
      }
      return { ok: true, requests: data?.groupJoinRequests || [] };
    } catch (err) {
      return { ok: false, error: `Roblox Open Cloud error: ${err.message}` };
    }
  },

  async acceptGroupJoinRequest(userIdOrPath) {
    const { groupId, openCloudKey } = getConfig().roblox;
    if (!groupId || !openCloudKey) {
      return { ok: false, error: 'ROBLOX_GROUP_ID and ROBLOX_OPEN_CLOUD_KEY must be configured.' };
    }
    const cleanId = String(userIdOrPath).split('/').pop();
    try {
      const res = await fetch(`https://apis.roblox.com/cloud/v2/groups/${encodeURIComponent(groupId)}/join-requests/${encodeURIComponent(cleanId)}:accept`, {
        method: 'POST',
        headers: { 'x-api-key': openCloudKey, 'Content-Type': 'application/json' },
        body: '{}',
      });
      const data = await res.json().catch(() => null);
      if (!res.ok) {
        return { ok: false, error: data?.message || `Roblox Open Cloud returned HTTP ${res.status}.` };
      }
      return { ok: true, data };
    } catch (err) {
      return { ok: false, error: `Roblox Open Cloud error: ${err.message}` };
    }
  },
};
