import { SlashCommandBuilder } from 'discord.js';
import { COMMAND_CATEGORIES, PERMISSION_LEVELS } from '../../../shared/constants/index.js';
import { buildAntiPingDirectivePayload } from '../../embeds/panels/communityPanels.js';

export default {
  name: 'testtag',
  description: 'Preview the WVRP Directive / Founder anti-ping Components V2 notice.',
  category: COMMAND_CATEGORIES.UTILITY,
  usage: '-testtag',
  minLevel: PERMISSION_LEVELS.STAFF,
  cooldown: 5,
  slash: new SlashCommandBuilder().setName('testtag').setDescription('Preview the Directive / Founder anti-ping notice.'),
  async execute(ctx) {
    return ctx.reply(buildAntiPingDirectivePayload(ctx.user.id, ctx.user.id));
  },
};
