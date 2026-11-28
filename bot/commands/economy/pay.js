import { SlashCommandBuilder } from 'discord.js';
import { COMMAND_CATEGORIES, PERMISSION_LEVELS } from '../../../shared/constants/index.js';
import { economyRepo } from '../../database/repositories/economyRepo.js';
import { getConfig } from '../../config/index.js';
import { statusPayload } from '../../embeds/builders/v2Builder.js';
import { formatCurrency } from '../../utils/formatters.js';

export default {
  name: 'pay',
  description: 'Transfer cash to another community member.',
  category: COMMAND_CATEGORIES.ECONOMY,
  usage: '-pay <@user> <amount>',
  minLevel: PERMISSION_LEVELS.MEMBER,
  cooldown: 3,
  slash: new SlashCommandBuilder()
    .setName('pay')
    .setDescription('Transfer cash to another WVRP member.')
    .addUserOption((o) => o.setName('user').setDescription('Recipient').setRequired(true))
    .addIntegerOption((o) => o.setName('amount').setDescription('Amount to send').setRequired(true).setMinValue(1)),
  async execute(ctx) {
    const target = await ctx.getUser(0, 'user');
    const amount = ctx.isSlash ? ctx.getInteger('amount') : Number.parseInt(ctx.args[1], 10);
    if (!target || target.bot || target.id === ctx.user.id || !Number.isFinite(amount) || amount <= 0) {
      return ctx.reply(statusPayload({ type: 'error', title: 'Invalid Transfer', message: 'Provide a valid non-bot recipient and positive amount.', ephemeral: true }));
    }
    const res = economyRepo.transferCash(ctx.guild.id, ctx.user.id, target.id, amount);
    const sym = getConfig().economy.currencySymbol;
    if (!res.ok) return ctx.reply(statusPayload({ type: 'error', title: 'Transfer Failed', message: res.error, ephemeral: true }));
    return ctx.reply(statusPayload({
      type: 'success',
      title: 'Payment Sent',
      message: `Sent **${formatCurrency(amount, sym)}** to <@${target.id}>.\n**Your Cash:** ${formatCurrency(res.sender.cash, sym)}`,
    }));
  },
};
