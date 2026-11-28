import { erlcLogService } from '../services/erlc/logService.js';
import { erlcApiClient } from '../services/erlc/apiClient.js';
import { erlcPlayerService } from '../services/erlc/playerService.js';
import { erlcServerService } from '../services/erlc/serverService.js';
import { shiftService } from '../services/shifts/shiftService.js';
import { sessionService } from '../services/sessions/sessionService.js';
import { systemHealthService } from '../services/monitoring/systemHealthService.js';
import { erlcRepo } from '../database/repositories/erlcRepo.js';
import { communityRepo } from '../database/repositories/communityRepo.js';
import { getChannelsConfig } from '../config/channels.js';
import { getConfig } from '../config/index.js';
import { createWvrpContainer, buildV2Payload } from '../embeds/builders/v2Builder.js';
import { buildLiveSessionsPanelPayload } from '../embeds/panels/sessionPanels.js';
import { getBrandingConfig } from '../config/branding.js';
import { logger } from '../utils/logger.js';

let intervalHandle = null;
let isRunning = false;

async function sendLogBatch(client, channelId, title, lines, color) {
  if (!channelId || lines.length === 0) return;
  const ch = await client.channels.fetch(channelId).catch(() => null);
  if (!ch?.isTextBased()) return;
  const container = createWvrpContainer({
    title,
    body: lines.slice(0, 15).join('\n').slice(0, 3800),
    color,
  });
  await ch.send(buildV2Payload({ containers: [container] })).catch(() => null);
}

export async function runErlcPollTick(client) {
  if (isRunning || !erlcApiClient.isConfigured()) return;
  isRunning = true;
  const intervalMs = getConfig().erlc.pollIntervalMs;
  systemHealthService.recordJobStart('erlc_polling', intervalMs);

  try {
    const cfg = getConfig();
    const channels = getChannelsConfig();
    const branding = getBrandingConfig();
    const logs = await erlcLogService.fetchAndStoreAll();

    if (logs.kills.newlyStored.length > 0) {
      await sendLogBatch(
        client,
        channels.erlcKillLogs,
        'ER:LC Kill Logs',
        logs.kills.newlyStored.map((k) => `• **${k.Killer}** eliminated **${k.Killed || k.Victim}** (<t:${k.Timestamp}:R>)`),
        branding.colors.danger
      );
    }

    if (logs.joins.newlyStored.length > 0) {
      await sendLogBatch(
        client,
        channels.erlcJoinLogs,
        'ER:LC Join / Leave Logs',
        logs.joins.newlyStored.map((j) => `• **${j.Player}** ${j.Join ? 'joined' : 'left'} (<t:${j.Timestamp}:R>)`),
        branding.colors.primary
      );
    }

    if (logs.commands.newlyStored.length > 0) {
      await sendLogBatch(
        client,
        channels.erlcCommandLogs || channels.erlcModLogs,
        'ER:LC Server Command Logs',
        logs.commands.newlyStored.map((c) => `• **${c.Player}**: \`${c.Command}\` (<t:${c.Timestamp}:R>)`),
        branding.colors.secondary
      );
    }

    if (logs.vehicles.newlyStored.length > 0) {
      await sendLogBatch(
        client,
        channels.erlcVehicleLogs,
        'ER:LC Vehicle Activity',
        logs.vehicles.newlyStored.map((v) => `• **${v.Owner}** — ${v.Name}${v.Texture ? ` (Texture: \`${v.Texture}\`)` : ''}`),
        branding.colors.neutral
      );
    }

    if (logs.calls.newlyStored.length > 0) {
      await sendLogBatch(
        client,
        channels.erlcCallLogs,
        'ER:LC Emergency Calls',
        logs.calls.newlyStored.map((c) => `• **${c.Caller}** — ${c.Text || '911 Call'}`),
        branding.colors.warning
      );
    }

    // Track ER:LC playtime, shift auto-pause/resume, session attendance, and live session status panel
    if (cfg.discord.guildId) {
      const [playersRes, srvRes, staffRes] = await Promise.all([
        erlcPlayerService.getPlayers({ fresh: true }),
        erlcServerService.getServerInfo({ fresh: true }),
        erlcPlayerService.getOnlineStaff(),
      ]);

      const mappings = new Map(erlcRepo.getAllMappings().map((m) => [m.roblox_id, m.discord_id]));
      if (playersRes.ok) {
        const intervalSec = Math.round(cfg.erlc.pollIntervalMs / 1000);
        for (const p of playersRes.players) {
          if (p.robloxId && mappings.has(p.robloxId)) {
            communityRepo.addPlaytime(cfg.discord.guildId, mappings.get(p.robloxId), intervalSec, 'erlc_seconds');
          }
        }
        await shiftService.syncInGameShifts(client, cfg.discord.guildId, playersRes.players);
      }

      const activeSession = sessionService.getActiveSession(cfg.discord.guildId);
      if (activeSession && srvRes.ok) {
        sessionService.updateSessionMetrics(activeSession.id, {
          playerCount: srvRes.server?.currentPlayers ?? (playersRes.ok ? playersRes.players.length : 0),
          queueCount: srvRes.server?.queueCount ?? 0,
        });
        if (staffRes.ok) {
          sessionService.syncStaffAttendance(activeSession.id, cfg.discord.guildId, staffRes.staff, mappings);
        }
      }

      const panelRow = communityRepo.getSessionStatusPanel(cfg.discord.guildId);
      if (panelRow) {
        const ch = await client.channels.fetch(panelRow.channel_id).catch(() => null);
        const msg = ch?.isTextBased() ? await ch.messages.fetch(panelRow.message_id).catch(() => null) : null;
        if (msg) {
          const srv = srvRes.ok ? srvRes.server : null;
          const payload = buildLiveSessionsPanelPayload({
            serverName: srv?.name || null,
            joinCode: srv?.joinKey || null,
            serverOwner: srv?.ownerId ? String(srv.ownerId) : null,
            playerCount: srv?.currentPlayers ?? (playersRes.ok ? playersRes.players.length : 0),
            queueCount: srv?.queueCount ?? 0,
            staffCount: staffRes?.ok ? staffRes.staff.length : 0,
            startedAt: panelRow.started_at,
            updatedAt: Date.now(),
            online: srvRes.ok,
          });
          await msg.edit(payload).catch(() => null);
          communityRepo.upsertSessionStatusPanel({
            guildId: cfg.discord.guildId,
            channelId: panelRow.channel_id,
            messageId: panelRow.message_id,
            startedAt: panelRow.started_at,
          });
        }
      }
    }

    await systemHealthService.recordJobFinish(client, 'erlc_polling', true);
  } catch (err) {
    logger.warn('ErlcPolling', `Polling cycle error: ${err.message}`);
    await systemHealthService.recordJobFinish(client, 'erlc_polling', false, err.message);
  } finally {
    isRunning = false;
  }
}

export function startErlcPolling(client) {
  stopErlcPolling();
  const intervalMs = getConfig().erlc.pollIntervalMs;
  intervalHandle = setInterval(() => {
    runErlcPollTick(client).catch(() => null);
  }, intervalMs);
  logger.info('ErlcPolling', `Started ER:LC polling loop every ${intervalMs}ms.`);
}

export function stopErlcPolling() {
  if (intervalHandle) {
    clearInterval(intervalHandle);
    intervalHandle = null;
  }
}
