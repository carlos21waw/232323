import { Events } from 'discord.js';
import { logger } from '../../utils/logger.js';

export default {
  name: Events.ClientReady,
  once: true,
  async execute(client) {
    logger.info('Bot', `Logged in as ${client.user.tag} across ${client.guilds.cache.size} guild(s).`);
  },
};
