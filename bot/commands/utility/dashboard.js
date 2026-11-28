import { SlashCommandBuilder } from 'discord.js';
import { COMMAND_CATEGORIES, PERMISSION_LEVELS } from '../../../shared/constants/index.js';
import { buildDashboardPayload } from '../../embeds/panels/communityPanels.js';
import { statusPayload } from '../../embeds/builders/v2Builder.js';

export default {
  name: 'dashboard',
  description: 'Post the interactive West Virginia Roleplay Dashboard with Links & Regulations.',
  category: COMMAND_CATEGORIES.UTILITY,
  usage: '-dashboard',
  minLevel: PERMISSION_LEVELS.MEMBER,
  cooldown: 5,
  slash: new SlashCommandBuilder()
    .setName('dashboard')
    .setDescription('Display the West Virginia Roleplay Dashboard with Important Links and View Regulations menu.'),
  async execute(ctx) {
    if (ctx.isSlash) {
      return ctx.reply(buildDashboardPayload());
    }
    await ctx.channel.send(buildDashboardPayload());
    return null;
  },
};
