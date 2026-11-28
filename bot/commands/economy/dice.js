import crypto from 'node:crypto';
import { SlashCommandBuilder } from 'discord.js';
import { COMMAND_CATEGORIES, PERMISSION_LEVELS } from '../../../shared/constants/index.js';
import { economyRepo } from '../../database/repositories/economyRepo.js';
import { getConfig } from '../../config/index.js';
import { statusPayload } from '../../embeds/builders/v2Builder.js';
import { formatCurrency } from '../../utils/formatters.js';

export default {
  name: 'dice',
  description: 'Roll a 6-sided die against the house.',
  category: COMMAND_CATEGORIES.ECONOMY,
  usage: '-dice <bet>',
  minLevel: PERMISSION_LEVELS.MEMBER,
  cooldown: 2,
  slash: new SlashCommandBuilder()
    .setName('dice')
    .setDescription('Roll dice against the house.')
    .addIntegerOption((o) => o.setName('bet').setDescription('Bet amount').setRequired(true).setMinValue(10).setMaxValue(25000)),
  async execute(ctx) {
    const bet = ctx.isSlash ? ctx.getInteger('bet') : Number.parseInt(ctx.args[0], 10);
    if (!Number.isFinite(bet) || bet < 10) return ctx.reply(statusPayload({ type: 'error', title: 'Invalid Bet', message: 'Minimum bet is 10.', ephemeral: true }));
    const acc = economyRepo.getAccount(ctx.guild.id, ctx.user.id);
    if (acc.cash < bet) return ctx.reply(statusPayload({ type: 'error', title: 'Insufficient Cash', message: 'Not enough cash on hand.', ephemeral: true }));

    const playerRoll = crypto.randomInt(1, 7);
    const houseRoll = crypto.randomInt(1, 7);
    const delta = playerRoll > houseRoll ? bet : playerRoll < houseRoll ? -bet : 0;
    const updated = delta !== 0 ? economyRepo.adjustCash(ctx.guild.id, ctx.user.id, delta, 'dice', `${playerRoll} vs ${houseRoll}`) : acc;
    const sym = getConfig().economy.currencySymbol;
    return ctx.reply(statusPayload({
      type: delta > 0 ? 'success' : delta < 0 ? 'error' : 'info',
      title: `Dice Roll — You: ${playerRoll} | House: ${houseRoll}`,
      message: delta === 0
        ? `Tie! Your bet was returned.\n**Cash:** ${formatCurrency(updated.cash, sym)}`
        : `${delta > 0 ? 'You won' : 'You lost'} **${formatCurrency(Math.abs(delta), sym)}**.\n**Cash:** ${formatCurrency(updated.cash, sym)}`,
    }));
  },
};
