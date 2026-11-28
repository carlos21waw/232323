import { SlashCommandBuilder } from 'discord.js';
import { COMMAND_CATEGORIES, PERMISSION_LEVELS } from '../../../shared/constants/index.js';
import { buildDiscordRegulationsPayload, buildGameRegulationsPayload } from '../../embeds/panels/communityPanels.js';

export default {
  name: 'regulation',
  description: 'Display official West Virginia Roleplay (WVRP) Discord & Game Regulations.',
  category: COMMAND_CATEGORIES.UTILITY,
  aliases: ['rules', 'regulations'],
  usage: '-regulation [discord|game]',
  minLevel: PERMISSION_LEVELS.MEMBER,
  cooldown: 5,
  slash: new SlashCommandBuilder()
    .setName('regulation')
    .setDescription('Display official West Virginia Roleplay Discord or Game regulations.')
    .addStringOption((o) =>
      o.setName('section')
        .setDescription('Choose Discord Regulations or Game Regulations')
        .setRequired(false)
        .addChoices(
          { name: 'Discord Regulations', value: 'discord' },
          { name: 'Game Regulations', value: 'game' },
        )
    ),
  async execute(ctx) {
    const choice = (ctx.isSlash ? ctx.getString('section') : ctx.args[0])?.toLowerCase();
    if (choice === 'game' || choice === 'ingame') {
      return ctx.reply(buildGameRegulationsPayload({ ephemeral: false }));
    }
    return ctx.reply(buildDiscordRegulationsPayload({ ephemeral: false }));
  },
};
