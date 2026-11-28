import { SlashCommandBuilder } from 'discord.js';
import { COMMAND_CATEGORIES, CATEGORY_LABELS, PERMISSION_LEVELS } from '../../../shared/constants/index.js';
import { buildCommandDirectoryPayload } from '../../embeds/panels/commandDirectoryPanel.js';
import { getConfig } from '../../config/index.js';

export default {
  name: 'commanddirectory',
  aliases: ['cmddir', 'directory'],
  description: 'Open the interactive WVRP command directory with category filter and pagination.',
  category: COMMAND_CATEGORIES.UTILITY,
  usage: '/commanddirectory [category]',
  minLevel: PERMISSION_LEVELS.MEMBER,
  cooldown: 3,
  slash: new SlashCommandBuilder()
    .setName('commanddirectory')
    .setDescription('Browse the complete dynamically registered WVRP command directory.')
    .addStringOption((o) =>
      o.setName('category')
        .setDescription('Optional starting category filter')
        .setRequired(false)
        .addChoices(
          ...Object.entries(CATEGORY_LABELS).slice(0, 24).map(([value, name]) => ({ name, value }))
        )
    ),
  async execute(ctx) {
    const prefix = getConfig().discord.prefix;
    const initialCat = (ctx.isSlash ? ctx.getString('category') : ctx.args[0])?.toLowerCase() || 'all';
    return ctx.reply(buildCommandDirectoryPayload({ client: ctx.client, prefix, selectedCategory: initialCat, page: 1 }));
  },
};
