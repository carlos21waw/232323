import { SlashCommandBuilder } from 'discord.js';
import { COMMAND_CATEGORIES, PERMISSION_LEVELS } from '../../../shared/constants/index.js';
import { buildCommandDirectoryPayload } from '../../embeds/panels/commandDirectoryPanel.js';
import { getConfig } from '../../config/index.js';

export default {
  name: 'commands',
  description: 'Browse the complete dynamically generated WVRP command directory.',
  category: COMMAND_CATEGORIES.UTILITY,
  aliases: ['help', 'cmds'],
  usage: '-commands [category]',
  minLevel: PERMISSION_LEVELS.MEMBER,
  cooldown: 3,
  slash: new SlashCommandBuilder()
    .setName('commands')
    .setDescription('Browse the complete dynamically generated WVRP command directory.'),
  async execute(ctx) {
    const prefix = getConfig().discord.prefix;
    const initialCat = (!ctx.isSlash && ctx.args[0]) ? ctx.args[0].toLowerCase() : 'all';
    return ctx.reply(buildCommandDirectoryPayload({ client: ctx.client, prefix, selectedCategory: initialCat, page: 1 }));
  },
};
