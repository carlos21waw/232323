import { Events } from 'discord.js';
import { initializeDatabase, closeDatabase } from './database/index.js';
import { createWvrpClient } from './client.js';
import { loadCommands } from './handlers/commandHandler.js';
import { loadEvents } from './handlers/eventHandler.js';
import { registerProcessErrorHandlers } from './handlers/errorHandler.js';
import { startErlcPolling, stopErlcPolling } from './jobs/erlcPolling.js';
import { startWatchdogMonitoring, stopWatchdogMonitoring } from './jobs/watchdogMonitoring.js';
import { startInactivityChecker, stopInactivityChecker } from './jobs/inactivityChecker.js';
import { startScheduledTasks, stopScheduledTasks } from './jobs/scheduledTasks.js';
import { systemHealthService } from './services/monitoring/systemHealthService.js';
import { getConfig } from './config/index.js';
import { logger } from './utils/logger.js';

export async function startBot({ skipLogin = false } = {}) {
  registerProcessErrorHandlers();
  const cfg = getConfig();

  const dbInfo = initializeDatabase();
  logger.info('Boot', `Database ready (migrations=${dbInfo.total}, appliedNow=${dbInfo.appliedNow}).`);

  const client = createWvrpClient();
  const cmdReport = await loadCommands(client);
  const evtReport = await loadEvents(client);

  if (cmdReport.failed.length > 0) {
    logger.warn('Boot', `${cmdReport.failed.length} command(s) failed to load.`, cmdReport.failed);
  }

  // Register Gateway & REST rate-limit telemetry listeners
  client.on(Events.ClientReady, () => {
    systemHealthService.recordGatewayState({ status: 'CONNECTED', pingMs: client.ws.ping });
  });
  client.on(Events.ShardDisconnect, (event) => {
    systemHealthService.recordGatewayState({ status: 'DISCONNECTED', error: `Code ${event?.code ?? 'unknown'}` });
  });
  client.on(Events.ShardReconnecting, () => {
    systemHealthService.recordGatewayState({ status: 'RECONNECTING' });
  });
  client.on(Events.ShardResume, () => {
    systemHealthService.recordGatewayState({ status: 'CONNECTED', pingMs: client.ws.ping, reconnected: true });
  });
  client.on(Events.Error, (err) => {
    systemHealthService.recordGatewayState({ status: 'DEGRADED', error: err.message });
  });
  client.rest.on('rateLimited', (info) => {
    systemHealthService.recordDiscordRateLimit(info);
  });

  // Register safe job restarters for automated self-healing
  systemHealthService.registerJobRestarter('erlc_polling', startErlcPolling);
  systemHealthService.registerJobRestarter('watchdog_monitoring', startWatchdogMonitoring);
  systemHealthService.registerJobRestarter('ticket_inactivity', startInactivityChecker);
  systemHealthService.registerJobRestarter('scheduled_tasks', startScheduledTasks);

  if (skipLogin || !cfg.discord.token) {
    if (!cfg.discord.token) {
      logger.warn('Boot', 'DISCORD_TOKEN is not set. Bot subsystems initialized in standby mode.');
    }
    return { client, cmdReport, evtReport, loggedIn: false };
  }

  await client.login(cfg.discord.token);

  startErlcPolling(client);
  startWatchdogMonitoring(client);
  startInactivityChecker(client);
  startScheduledTasks(client);

  const shutdown = async () => {
    logger.info('Boot', 'Shutting down WVRP bot gracefully...');
    stopErlcPolling();
    stopWatchdogMonitoring();
    stopInactivityChecker();
    stopScheduledTasks();
    await client.destroy();
    closeDatabase();
    process.exit(0);
  };

  process.once('SIGINT', shutdown);
  process.once('SIGTERM', shutdown);

  return { client, cmdReport, evtReport, loggedIn: true };
}

if (import.meta.url === `file://${process.argv[1]}`) {
  startBot().catch((err) => {
    logger.error('Boot', 'Fatal startup failure', err);
    process.exit(1);
  });
}
