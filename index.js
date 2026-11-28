import { startBot } from './bot/index.js';
import { startPortalServer } from './dashboard/server.js';
import { logger } from './bot/utils/logger.js';

async function main() {
  const bot = await startBot();
  startPortalServer(bot.client);
  logger.info('Main', `WVRP runtime active (commands=${bot.cmdReport.loaded.length}, events=${bot.evtReport.loaded.length}, discordLoggedIn=${bot.loggedIn}).`);
}

main().catch((err) => {
  logger.error('Main', 'Fatal runtime error', err);
  process.exit(1);
});
