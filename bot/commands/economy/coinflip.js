import crypto from 'node:crypto';
import { SlashCommandBuilder } from 'discord.js';
import { COMMAND_CATEGORIES, PERMISSION_LEVELS } from '../../../shared/constants/index.js';
import { economyRepo } from '../../database/repositories/economyRepo.js';
import { getConfig } from '../../config/index.js';
import { statusPayload } from '../../embeds/builders/v2Builder.js';
import { formatCurrency } from '../../utils/formatters.js';

export default {
  name: 'coinflip',
  description: 'Bet cash on a coin flip (heads or tails).',
  category: COMMAND_CATEGORIES.ECONOMY,
  aliases: ['cf'],
  usage: '-coinflip <heads|tails> <bet>',
  minLevel: PERMISSION_LEVELS.MEMBER,
  cooldown: 2,
  slash: new SlashCommandBuilder()
    .setName('coinflip')
    .setDescription('Bet cash on heads or tails.')
    .addStringOption((o) => o.setName('side').setDescription('Heads or Tails').setRequired(true).addChoices({ name: 'Heads', value: 'heads' }, { name: 'Tails', value: 'tails' }))
    .addIntegerOption((o) => o.setName('bet').setDescription('Bet amount').setRequired(true).setMinValue(10).setMaxValue(50000)),
  async execute(ctx) {
    const side = (ctx.isSlash ? ctx.getString('side') : ctx.args[0])?.toLowerCase();
    const bet = ctx.isSlash ? ctx.getInteger('bet') : Number.parseInt(ctx.args[1], 10);
    if (!['heads', 'tails'].includes(side) || !Number.isFinite(bet) || bet < 10) {
      return ctx.reply(statusPayload({ type: 'error', title: 'Invalid Bet', message: 'Usage: `-coinflip <heads|tails> <bet>` (min 10).', ephemeral: true }));
    }
    const acc = economyRepo.getAccount(ctx.guild.id, ctx.user.id);
    if (acc.cash < bet) return ctx.reply(statusPayload({ type: 'error', title: 'Insufficient Cash', message: 'You do not have enough cash on hand.', ephemeral: true }));

    const result = crypto.randomInt(0, 2) === 0 ? 'heads' : 'tails';
    const won = result === side;
    const updated = economyRepo.adjustCash(ctx.guild.id, ctx.user.id, won ? bet : -bet, 'coinflip', `${side} vs ${result}`);
    const sym = getConfig().economy.currencySymbol;
    return ctx.reply(statusPayload({
      type: won ? 'success' : 'error',
      title: `Coinflip — ${result.toUpperCase()}`,
      message: won
        ? `You won **${formatCurrency(bet, sym)}**!\n**Cash:** ${formatCurrency(updated.cash, sym)}`
        : `You lost **${formatCurrency(bet, sym)}**.\n**Cash:** ${formatCurrency(updated.cash, sym)}`,
    }));
  },
};
