import { SlashCommandBuilder } from 'discord.js';
import { COMMAND_CATEGORIES, PERMISSION_LEVELS } from '../../../shared/constants/index.js';
import { economyRepo } from '../../database/repositories/economyRepo.js';
import { getConfig } from '../../config/index.js';
import { statusPayload } from '../../embeds/builders/v2Builder.js';
import { formatCurrency } from '../../utils/formatters.js';

export default {
  name: 'leaderboard',
  description: 'View the richest WVRP economy members.',
  category: COMMAND_CATEGORIES.ECONOMY,
  aliases: ['lb', 'rich'],
  usage: '-leaderboard',
  minLevel: PERMISSION_LEVELS.MEMBER,
  cooldown: 5,
  slash: new SlashCommandBuilder().setName('leaderboard').setDescription('View the WVRP economy leaderboard.'),
  async execute(ctx) {
    const rows = economyRepo.leaderboard(ctx.guild.id, 10);
    const sym = getConfig().economy.currencySymbol;
    const body = rows.length
      ? rows.map((r, i) => `**#${i + 1}** <@${r.user_id}> — **${formatCurrency(r.total, sym)}** (Cash: ${formatCurrency(r.cash, sym)} | Bank: ${formatCurrency(r.bank, sym)})`).join('\n')
      : 'No economy balances recorded yet.';
    return ctx.reply(statusPayload({ type: 'info', title: 'WVRP Economy Leaderboard', message: body }));
  },
};
