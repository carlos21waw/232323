import { SlashCommandBuilder } from 'discord.js';
import { COMMAND_CATEGORIES, PERMISSION_LEVELS } from '../../../shared/constants/index.js';
import { buildWelcomePayload } from '../../embeds/panels/communityPanels.js';

export default {
  name: 'testwelcome',
  description: 'Preview the WVRP welcome Components V2 panel.',
  category: COMMAND_CATEGORIES.UTILITY,
  usage: '-testwelcome',
  minLevel: PERMISSION_LEVELS.STAFF,
  cooldown: 5,
  slash: new SlashCommandBuilder().setName('testwelcome').setDescription('Preview the WVRP welcome Components V2 panel.'),
  async execute(ctx) {
    return ctx.reply(buildWelcomePayload(ctx.member, ctx.guild.memberCount));
  },
};
