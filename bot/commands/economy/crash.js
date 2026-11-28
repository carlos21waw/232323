import crypto from 'node:crypto';
import { SlashCommandBuilder } from 'discord.js';
import { COMMAND_CATEGORIES, PERMISSION_LEVELS } from '../../../shared/constants/index.js';
import { economyRepo } from '../../database/repositories/economyRepo.js';
import { getConfig } from '../../config/index.js';
import { statusPayload } from '../../embeds/builders/v2Builder.js';
import { formatCurrency } from '../../utils/formatters.js';

export default {
  name: 'crash',
  description: 'Set a target multiplier (e.g. 2.0) and see if the rocket passes it before crashing.',
  category: COMMAND_CATEGORIES.ECONOMY,
  usage: '-crash <bet> <target_multiplier>',
  minLevel: PERMISSION_LEVELS.MEMBER,
  cooldown: 2,
  slash: new SlashCommandBuilder()
    .setName('crash')
    .setDescription('Bet on a crash multiplier.')
    .addIntegerOption((o) => o.setName('bet').setDescription('Bet amount').setRequired(true).setMinValue(10).setMaxValue(25000))
    .addNumberOption((o) => o.setName('multiplier').setDescription('Target cashout multiplier (1.2 to 10.0)').setRequired(true).setMinValue(1.2).setMaxValue(10.0)),
  async execute(ctx) {
    const bet = ctx.isSlash ? ctx.getInteger('bet') : Number.parseInt(ctx.args[0], 10);
    const target = ctx.isSlash ? ctx.interaction.options.getNumber('multiplier') : Number.parseFloat(ctx.args[1]);
    if (!Number.isFinite(bet) || bet < 10 || !Number.isFinite(target) || target < 1.2 || target > 10) {
      return ctx.reply(statusPayload({ type: 'error', title: 'Invalid Arguments', message: 'Usage: `-crash <bet> <multiplier 1.2-10.0>`', ephemeral: true }));
    }
    const acc = economyRepo.getAccount(ctx.guild.id, ctx.user.id);
    if (acc.cash < bet) return ctx.reply(statusPayload({ type: 'error', title: 'Insufficient Cash', message: 'Not enough cash on hand.', ephemeral: true }));

    // Fair house-edge crash point
    const r = crypto.randomInt(1, 10000) / 10000;
    const crashPoint = Math.max(1.0, Math.floor((0.97 / (1 - r)) * 100) / 100);
    const won = crashPoint >= target;
    const net = won ? Math.floor(bet * target) - bet : -bet;
    const updated = economyRepo.adjustCash(ctx.guild.id, ctx.user.id, net, 'crash', `Target ${target}x, crashed ${crashPoint}x`);
    const sym = getConfig().economy.currencySymbol;
    return ctx.reply(statusPayload({
      type: won ? 'success' : 'error',
      title: `Crash — Crashed at ${crashPoint.toFixed(2)}x`,
      message: won
        ? `Cashed out at **${target.toFixed(2)}x**! Profit: **+${formatCurrency(net, sym)}**\n**Cash:** ${formatCurrency(updated.cash, sym)}`
        : `Crashed before **${target.toFixed(2)}x**! Lost **${formatCurrency(bet, sym)}**.\n**Cash:** ${formatCurrency(updated.cash, sym)}`,
    }));
  },
};
