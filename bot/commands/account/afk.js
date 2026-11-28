import { SlashCommandBuilder } from 'discord.js';
import { COMMAND_CATEGORIES, PERMISSION_LEVELS } from '../../../shared/constants/index.js';
import { communityRepo } from '../../database/repositories/communityRepo.js';
import { statusPayload } from '../../embeds/builders/v2Builder.js';

export default {
  name: 'afk',
  description: 'Set your AFK status with an optional reason.',
  category: COMMAND_CATEGORIES.ACCOUNT,
  usage: '/afk [reason]',
  minLevel: PERMISSION_LEVELS.MEMBER,
  cooldown: 3,
  slash: new SlashCommandBuilder()
    .setName('afk')
    .setDescription('Set your AFK status.')
    .addStringOption((o) => o.setName('reason').setDescription('Reason for going AFK').setRequired(false)),
  async execute(ctx) {
    const reason = (ctx.isSlash ? ctx.getString('reason') : ctx.getRestText(0)) || 'AFK';
    communityRepo.setAfk(ctx.guild.id, ctx.user.id, reason);
    return ctx.reply(statusPayload({
      type: 'info',
      title: 'AFK Status Set',
      message: `<@${ctx.user.id}> is now AFK: **${reason}**`,
    }));
  },
};
