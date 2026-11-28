import { SlashCommandBuilder } from 'discord.js';
import { COMMAND_CATEGORIES, PERMISSION_LEVELS } from '../../../shared/constants/index.js';
import { buildBoostPayload } from '../../embeds/panels/communityPanels.js';

export default {
  name: 'testboost',
  description: 'Preview the WVRP server boost Components V2 panel.',
  category: COMMAND_CATEGORIES.UTILITY,
  usage: '-testboost',
  minLevel: PERMISSION_LEVELS.STAFF,
  cooldown: 5,
  slash: new SlashCommandBuilder().setName('testboost').setDescription('Preview the WVRP server boost Components V2 panel.'),
  async execute(ctx) {
    return ctx.reply(buildBoostPayload(ctx.member, ctx.guild.premiumSubscriptionCount || 1));
  },
};
