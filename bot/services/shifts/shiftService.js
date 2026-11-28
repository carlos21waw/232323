import { staffRepo } from '../../database/repositories/staffRepo.js';
import { erlcRepo } from '../../database/repositories/erlcRepo.js';
import { erlcPlayerService } from '../erlc/playerService.js';
import { communityRepo } from '../../database/repositories/communityRepo.js';

export const shiftService = {
  async startShift(guildId, userId, department = 'General Staff') {
    const mapping = erlcRepo.getMappingByDiscordId(userId);
    let erlcVerified = false;
    if (mapping) {
      const online = await erlcPlayerService.getOnlineStaff();
      if (online.ok) {
        erlcVerified = online.staff.some((p) => p.robloxId && p.robloxId === mapping.roblox_id);
      }
    }
    return staffRepo.startShift(guildId, userId, department, erlcVerified);
  },

  endShift(guildId, userId, notes = null) {
    const res = staffRepo.endShift(guildId, userId, notes);
    if (res.ok && res.shift?.duration_ms) {
      const sec = Math.floor(res.shift.duration_ms / 1000);
      if (sec > 0) communityRepo.addPlaytime(guildId, userId, sec, 'shift_seconds');
    }
    return res;
  },

  async getOnlineStaffSummary(guildId) {
    const activeShifts = staffRepo.listActiveShifts(guildId);
    const mappings = erlcRepo.getAllMappings();
    const byRobloxId = new Map(mappings.map((m) => [m.roblox_id, m]));

    const erlcStaffRes = await erlcPlayerService.getOnlineStaff();
    const matchedInGame = [];
    if (erlcStaffRes.ok) {
      for (const p of erlcStaffRes.staff) {
        const mapped = p.robloxId ? byRobloxId.get(p.robloxId) : null;
        matchedInGame.push({
          ...p,
          discordId: mapped?.discord_id || null,
        });
      }
    }

    return {
      activeShifts,
      erlcAvailable: erlcStaffRes.ok,
      erlcError: erlcStaffRes.error || null,
      inGameStaff: matchedInGame,
    };
  },

  async syncInGameShifts(client, guildId, onlinePlayers = []) {
    if (!guildId) return { paused: 0, resumed: 0 };
    const activeShifts = staffRepo.listActiveShifts(guildId);
    if (activeShifts.length === 0) return { paused: 0, resumed: 0 };

    const mappings = erlcRepo.getAllMappings();
    const byDiscordId = new Map(mappings.map((m) => [m.discord_id, m.roblox_id]));
    const onlineRobloxIds = new Set(onlinePlayers.map((p) => p.robloxId).filter(Boolean));
    const { buildShiftPausedDmPayload, buildShiftResumedDmPayload } = await import('../../embeds/panels/staffPanels.js');
    const { dmService } = await import('../notifications/dmService.js');

    let paused = 0;
    let resumed = 0;

    for (const shift of activeShifts) {
      const robloxId = byDiscordId.get(shift.user_id);
      if (!robloxId) continue;
      const inGame = onlineRobloxIds.has(robloxId);

      if (inGame && !shift.erlc_verified && !shift.paused) {
        staffRepo.markShiftErlcVerified(shift.id);
      } else if (shift.erlc_verified && !shift.paused && !inGame) {
        const updated = staffRepo.pauseShift(shift.id);
        if (updated) {
          paused += 1;
          await dmService.sendTrackedDm({
            client,
            guildId,
            userId: shift.user_id,
            actorId: client?.user?.id || null,
            eventType: 'shift_paused',
            referenceCode: String(shift.id),
            dedupeKey: `shift_paused:${shift.id}:${updated.paused_at}`,
            payload: buildShiftPausedDmPayload(),
          });
        }
      } else if (shift.paused && inGame) {
        const pausedMarker = shift.paused_at || Date.now();
        const updated = staffRepo.resumeShift(shift.id);
        if (updated) {
          resumed += 1;
          await dmService.sendTrackedDm({
            client,
            guildId,
            userId: shift.user_id,
            actorId: client?.user?.id || null,
            eventType: 'shift_resumed',
            referenceCode: String(shift.id),
            dedupeKey: `shift_resumed:${shift.id}:${pausedMarker}`,
            payload: buildShiftResumedDmPayload(),
          });
        }
      }
    }

    return { paused, resumed };
  },
};
