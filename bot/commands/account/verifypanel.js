import { SlashCommandBuilder } from 'discord.js';
import { COMMAND_CATEGORIES, PERMISSION_LEVELS } from '../../../shared/constants/index.js';
import { buildVerificationPanelPayload } from '../../embeds/panels/communityPanels.js';
import { statusPayload } from '../../embeds/builders/v2Builder.js';

export default {
  name: 'verifypanel',
  description: 'Post the interactive WVRP Roblox Verification panel.',
  category: COMMAND_CATEGORIES.ACCOUNT,
  usage: '-verifypanel',
  minLevel: PERMISSION_LEVELS.MANAGEMENT,
  cooldown: 5,
  slash: new SlashCommandBuilder()
    .setName('verifypanel')
    .setDescription('Post the interactive WVRP Roblox Verification panel.'),
  async execute(ctx) {
    await ctx.channel.send(buildVerificationPanelPayload());
    if (ctx.isSlash) {
      await ctx.reply(statusPayload({
        type: 'success',
        title: 'Verification Panel Posted',
        message: 'Posted the WVRP Roblox Verification panel in this channel.',
        ephemeral: true,
      }));
    }
  },
};
