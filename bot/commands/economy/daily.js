import { SlashCommandBuilder } from 'discord.js';
import { COMMAND_CATEGORIES, PERMISSION_LEVELS } from '../../../shared/constants/index.js';
import { economyService } from '../../services/economy/economyService.js';
import { getConfig } from '../../config/index.js';
import { statusPayload } from '../../embeds/builders/v2Builder.js';
import { formatCurrency, formatDuration } from '../../utils/formatters.js';

export default {
  name: 'daily',
  description: 'Claim your daily WVRP economy reward.',
  category: COMMAND_CATEGORIES.ECONOMY,
  usage: '-daily',
  minLevel: PERMISSION_LEVELS.MEMBER,
  cooldown: 3,
  slash: new SlashCommandBuilder().setName('daily').setDescription('Claim your daily WVRP reward.'),
  async execute(ctx) {
    const res = economyService.claimDaily(ctx.guild.id, ctx.user.id);
    const sym = getConfig().economy.currencySymbol;
    if (!res.ok) {
      return ctx.reply(statusPayload({
        type: 'warning',
        title: 'Daily Already Claimed',
        message: `You can claim your next daily reward in **${formatDuration(res.remainingMs)}**.`,
        ephemeral: true,
      }));
    }
    return ctx.reply(statusPayload({
      type: 'success',
      title: 'Daily Reward Claimed',
      message: `You received **${formatCurrency(res.reward, sym)}**!\n**Cash on Hand:** ${formatCurrency(res.account.cash, sym)}`,
    }));
  },
};
