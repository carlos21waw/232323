import { SlashCommandBuilder } from 'discord.js';
import { COMMAND_CATEGORIES, PERMISSION_LEVELS } from '../../../shared/constants/index.js';
import { buildMarketplacePanelPayload } from '../../embeds/panels/communityPanels.js';
import { statusPayload } from '../../embeds/builders/v2Builder.js';

export default {
  name: 'marketplace',
  description: 'Post the interactive WVRP Marketplace hub panel.',
  category: COMMAND_CATEGORIES.ECONOMY,
  aliases: ['mkt'],
  usage: '-marketplace',
  minLevel: PERMISSION_LEVELS.MANAGEMENT,
  cooldown: 5,
  slash: new SlashCommandBuilder()
    .setName('marketplace')
    .setDescription('Post the interactive West Virginia Roleplay Marketplace panel.'),
  async execute(ctx) {
    await ctx.channel.send(buildMarketplacePanelPayload());
    if (ctx.isSlash) {
      await ctx.reply(statusPayload({
        type: 'success',
        title: 'Marketplace Posted',
        message: 'Posted the WVRP Marketplace panel in this channel.',
        ephemeral: true,
      }));
    }
  },
};
