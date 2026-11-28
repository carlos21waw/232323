import { watchdogService } from '../services/watchdog/watchdogService.js';
import { watchdogRepo } from '../database/repositories/watchdogRepo.js';
import { buildWatchdogAlertPayload } from '../embeds/panels/watchdogPanels.js';
import { systemHealthService } from '../services/monitoring/systemHealthService.js';
import { getChannelsConfig } from '../config/channels.js';
import { getConfig } from '../config/index.js';
import { logger } from '../utils/logger.js';

let handle = null;
const INTERVAL_MS = 60000;

export async function runWatchdogTick(client) {
  const guildId = getConfig().discord.guildId;
  systemHealthService.recordJobStart('watchdog_monitoring', INTERVAL_MS);
  if (!guildId) {
    systemHealthService.recordJobFinish('watchdog_monitoring', true);
    return;
  }
  try {
    const res = await watchdogService.runAnalysis({ guildId });
    if (!res.ok) {
      systemHealthService.recordJobFinish('watchdog_monitoring', false, res.error || 'Watchdog analysis error');
      return;
    }

    if (res.created.length > 0) {
      const chId = getChannelsConfig().watchdogAlerts;
      if (chId) {
        const ch = await client.channels.fetch(chId).catch(() => null);
        if (ch?.isTextBased()) {
          for (const incident of res.created) {
            const msg = await ch.send(buildWatchdogAlertPayload(incident)).catch(() => null);
            if (msg) watchdogRepo.attachMessage(incident.id, ch.id, msg.id);
          }
        }
      }
    }
    systemHealthService.recordJobFinish('watchdog_monitoring', true);
  } catch (err) {
    logger.warn('WatchdogJob', `Watchdog tick failed: ${err.message}`);
    systemHealthService.recordJobFinish('watchdog_monitoring', false, err.message);
  }
}

export function startWatchdogMonitoring(client) {
  stopWatchdogMonitoring();
  handle = setInterval(() => {
    runWatchdogTick(client).catch(() => null);
  }, INTERVAL_MS);
  logger.info('WatchdogJob', 'Started Watchdog background monitoring (60s interval).');
}

export function stopWatchdogMonitoring() {
  if (handle) {
    clearInterval(handle);
    handle = null;
  }
}
