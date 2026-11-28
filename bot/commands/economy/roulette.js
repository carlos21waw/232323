import crypto from 'node:crypto';
import { SlashCommandBuilder } from 'discord.js';
import { COMMAND_CATEGORIES, PERMISSION_LEVELS } from '../../../shared/constants/index.js';
import { economyRepo } from '../../database/repositories/economyRepo.js';
import { getConfig } from '../../config/index.js';
import { statusPayload } from '../../embeds/builders/v2Builder.js';
import { formatCurrency } from '../../utils/formatters.js';

const RED_NUMS = new Set([1, 3, 5, 7, 9, 12, 14, 16, 18, 19, 21, 23, 25, 27, 30, 32, 34, 36]);

export default {
  name: 'roulette',
  description: 'Bet on red, black, or green in WVRP Roulette.',
  category: COMMAND_CATEGORIES.ECONOMY,
  usage: '-roulette <red|black|green> <bet>',
  minLevel: PERMISSION_LEVELS.MEMBER,
  cooldown: 2,
  slash: new SlashCommandBuilder()
    .setName('roulette')
    .setDescription('Spin the WVRP roulette wheel.')
    .addStringOption((o) => o.setName('color').setDescription('Color choice').setRequired(true).addChoices(
      { name: 'Red (2x)', value: 'red' },
      { name: 'Black (2x)', value: 'black' },
      { name: 'Green (14x)', value: 'green' },
    ))
    .addIntegerOption((o) => o.setName('bet').setDescription('Bet amount').setRequired(true).setMinValue(10).setMaxValue(25000)),
  async execute(ctx) {
    const color = (ctx.isSlash ? ctx.getString('color') : ctx.args[0])?.toLowerCase();
    const bet = ctx.isSlash ? ctx.getInteger('bet') : Number.parseInt(ctx.args[1], 10);
    if (!['red', 'black', 'green'].includes(color) || !Number.isFinite(bet) || bet < 10) {
      return ctx.reply(statusPayload({ type: 'error', title: 'Invalid Bet', message: 'Usage: `-roulette <red|black|green> <bet>`', ephemeral: true }));
    }
    const acc = economyRepo.getAccount(ctx.guild.id, ctx.user.id);
    if (acc.cash < bet) return ctx.reply(statusPayload({ type: 'error', title: 'Insufficient Cash', message: 'Not enough cash on hand.', ephemeral: true }));

    const spin = crypto.randomInt(0, 37);
    const landed = spin === 0 ? 'green' : (RED_NUMS.has(spin) ? 'red' : 'black');
    const won = landed === color;
    const net = won ? (color === 'green' ? bet * 13 : bet) : -bet;
    const updated = economyRepo.adjustCash(ctx.guild.id, ctx.user.id, net, 'roulette', `${spin} (${landed})`);
    const sym = getConfig().economy.currencySymbol;
    return ctx.reply(statusPayload({
      type: won ? 'success' : 'error',
      title: `Roulette — ${spin} (${landed.toUpperCase()})`,
      message: won
        ? `Winner! You gained **+${formatCurrency(net, sym)}**.\n**Cash:** ${formatCurrency(updated.cash, sym)}`
        : `Lost **${formatCurrency(bet, sym)}**.\n**Cash:** ${formatCurrency(updated.cash, sym)}`,
    }));
  },
};
