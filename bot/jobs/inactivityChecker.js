import { ticketRepo } from '../database/repositories/ticketRepo.js';
import { buildIdleWarningPayload } from '../embeds/panels/ticketPanels.js';
import { systemHealthService } from '../services/monitoring/systemHealthService.js';
import { getConfig } from '../config/index.js';
import { formatDuration } from '../utils/formatters.js';
import { logger } from '../utils/logger.js';

let handle = null;
const INTERVAL_MS = 300000;
const IDLE_THRESHOLD_MS = 24 * 60 * 60 * 1000;

export async function runInactivityCheck(client) {
  const guildId = getConfig().discord.guildId;
  systemHealthService.recordJobStart('ticket_inactivity', INTERVAL_MS);
  if (!guildId) {
    systemHealthService.recordJobFinish('ticket_inactivity', true);
    return;
  }
  try {
    const openTickets = ticketRepo.listOpenByGuild(guildId);
    const now = Date.now();
    for (const ticket of openTickets) {
      if (ticket.idle_warned_at) continue;
      if (now - ticket.last_activity_at < IDLE_THRESHOLD_MS) continue;
      const ch = await client.channels.fetch(ticket.channel_id).catch(() => null);
      if (!ch?.isTextBased()) continue;
      ticketRepo.markIdleWarned(ticket.id);
      await ch.send(buildIdleWarningPayload(ticket, formatDuration(now - ticket.last_activity_at))).catch(() => null);
    }
    systemHealthService.recordJobFinish('ticket_inactivity', true);
  } catch (err) {
    logger.warn('InactivityJob', `Ticket inactivity check failed: ${err.message}`);
    systemHealthService.recordJobFinish('ticket_inactivity', false, err.message);
  }
}

export function startInactivityChecker(client) {
  stopInactivityChecker();
  handle = setInterval(() => {
    runInactivityCheck(client).catch(() => null);
  }, INTERVAL_MS);
  logger.info('InactivityJob', 'Started ticket inactivity checker (5m interval).');
}

export function stopInactivityChecker() {
  if (handle) {
    clearInterval(handle);
    handle = null;
  }
}
