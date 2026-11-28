import { SlashCommandBuilder } from 'discord.js';
import { COMMAND_CATEGORIES, PERMISSION_LEVELS } from '../../../shared/constants/index.js';
import { economyRepo } from '../../database/repositories/economyRepo.js';
import { getConfig } from '../../config/index.js';
import { statusPayload } from '../../embeds/builders/v2Builder.js';
import { formatCurrency } from '../../utils/formatters.js';

export default {
  name: 'withdraw',
  description: 'Withdraw cash from your WVRP bank account.',
  category: COMMAND_CATEGORIES.ECONOMY,
  aliases: ['wd'],
  usage: '-withdraw <amount|all>',
  minLevel: PERMISSION_LEVELS.MEMBER,
  cooldown: 2,
  slash: new SlashCommandBuilder()
    .setName('withdraw')
    .setDescription('Withdraw cash from your WVRP bank account.')
    .addStringOption((o) => o.setName('amount').setDescription('Amount or "all"').setRequired(true)),
  async execute(ctx) {
    const raw = (ctx.isSlash ? ctx.getString('amount') : ctx.args[0])?.toLowerCase();
    const amt = raw === 'all' ? 'all' : Number.parseInt(raw, 10);
    if (amt !== 'all' && (!Number.isFinite(amt) || amt <= 0)) {
      return ctx.reply(statusPayload({ type: 'error', title: 'Invalid Amount', message: 'Provide a positive number or `all`.', ephemeral: true }));
    }
    const res = economyRepo.withdraw(ctx.guild.id, ctx.user.id, amt);
    const sym = getConfig().economy.currencySymbol;
    if (!res.ok) return ctx.reply(statusPayload({ type: 'error', title: 'Withdraw Failed', message: res.error, ephemeral: true }));
    return ctx.reply(statusPayload({
      type: 'success',
      title: 'Withdrawal Successful',
      message: `Withdrew **${formatCurrency(res.amount, sym)}**.\n**Cash:** ${formatCurrency(res.account.cash, sym)} • **Bank:** ${formatCurrency(res.account.bank, sym)}`,
    }));
  },
};
