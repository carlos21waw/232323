import { SlashCommandBuilder } from 'discord.js';
import { COMMAND_CATEGORIES, PERMISSION_LEVELS } from '../../../shared/constants/index.js';
import { economyService } from '../../services/economy/economyService.js';
import { getConfig } from '../../config/index.js';
import { statusPayload } from '../../embeds/builders/v2Builder.js';
import { formatCurrency, formatDuration } from '../../utils/formatters.js';

export default {
  name: 'work',
  description: 'Work a West Virginia community shift to earn cash.',
  category: COMMAND_CATEGORIES.ECONOMY,
  usage: '-work',
  minLevel: PERMISSION_LEVELS.MEMBER,
  cooldown: 3,
  slash: new SlashCommandBuilder().setName('work').setDescription('Complete a community shift to earn Mountaineer Bucks.'),
  async execute(ctx) {
    const res = economyService.work(ctx.guild.id, ctx.user.id);
    const sym = getConfig().economy.currencySymbol;
    if (!res.ok) {
      return ctx.reply(statusPayload({
        type: 'warning',
        title: 'Shift Cooldown',
        message: `You can work again in **${formatDuration(res.remainingMs)}**.`,
        ephemeral: true,
      }));
    }
    return ctx.reply(statusPayload({
      type: 'success',
      title: 'Shift Completed',
      message: `You ${res.job} and earned **${formatCurrency(res.reward, sym)}**!\n**Cash:** ${formatCurrency(res.account.cash, sym)}`,
    }));
  },
};
