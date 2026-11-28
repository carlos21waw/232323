import { getConfig } from '../../config/index.js';
import { communityRepo } from '../../database/repositories/communityRepo.js';
import { robloxService } from '../roblox/robloxService.js';
import { integrationStatusStore } from '../monitoring/integrationStatusStore.js';

export const bloxlinkService = {
  isConfigured() {
    return Boolean(getConfig().roblox.bloxlinkApiKey);
  },

  async resolveDiscordToRoblox(guildId, discordId) {
    const apiKey = getConfig().roblox.bloxlinkApiKey;
    if (apiKey && guildId) {
      const startedAt = Date.now();
      try {
        const res = await fetch(`https://api.blox.link/v4/public/guilds/${encodeURIComponent(guildId)}/discord-to-roblox/${encodeURIComponent(discordId)}`, {
          headers: { 'Authorization': apiKey },
        });
        const latencyMs = Date.now() - startedAt;
        const data = await res.json().catch(() => null);
        if (res.ok && data?.robloxID) {
          integrationStatusStore.record('Bloxlink', { ok: true, latencyMs });
          const rbx = await robloxService.getUserById(data.robloxID);
          if (rbx.ok) {
            communityRepo.upsertRobloxAccount({
              discordId,
              robloxId: rbx.user.id,
              robloxUsername: rbx.user.username,
              displayName: rbx.user.displayName,
              verifiedVia: 'bloxlink',
            });
            return { ok: true, source: 'bloxlink', user: rbx.user };
          }
          return {
            ok: true,
            source: 'bloxlink',
            user: { id: String(data.robloxID), username: String(data.robloxID), displayName: null, groupRank: null },
          };
        }
        integrationStatusStore.record('Bloxlink', { ok: res.ok, latencyMs, error: res.ok ? null : `HTTP ${res.status}` });
      } catch (err) {
        integrationStatusStore.record('Bloxlink', { ok: false, latencyMs: Date.now() - startedAt, error: err.message });
      }
    }

    const stored = communityRepo.getRobloxAccount(discordId);
    if (stored) {
      const rbx = await robloxService.getUserById(stored.roblox_id);
      if (rbx.ok) return { ok: true, source: 'database', user: rbx.user };
      return {
        ok: true,
        source: 'database',
        user: {
          id: stored.roblox_id,
          username: stored.roblox_username,
          displayName: stored.display_name,
          groupRank: null,
        },
      };
    }

    return {
      ok: false,
      error: apiKey
        ? 'No linked Roblox account found via Bloxlink or local mapping.'
        : 'BLOXLINK_API_KEY is not configured and no local Roblox mapping exists for this user.',
    };
  },
};
