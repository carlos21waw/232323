import crypto from 'node:crypto';
import { SlashCommandBuilder } from 'discord.js';
import { COMMAND_CATEGORIES, PERMISSION_LEVELS } from '../../../shared/constants/index.js';
import { economyRepo } from '../../database/repositories/economyRepo.js';
import { getConfig } from '../../config/index.js';
import { statusPayload } from '../../embeds/builders/v2Builder.js';
import { formatCurrency } from '../../utils/formatters.js';

const SYMBOLS = ['🍒', '🍋', '🔔', '💎', '7️⃣'];

export default {
  name: 'slots',
  description: 'Spin the WVRP slot machine.',
  category: COMMAND_CATEGORIES.ECONOMY,
  usage: '-slots <bet>',
  minLevel: PERMISSION_LEVELS.MEMBER,
  cooldown: 2,
  slash: new SlashCommandBuilder()
    .setName('slots')
    .setDescription('Spin the WVRP slot machine.')
    .addIntegerOption((o) => o.setName('bet').setDescription('Bet amount').setRequired(true).setMinValue(10).setMaxValue(25000)),
  async execute(ctx) {
    const bet = ctx.isSlash ? ctx.getInteger('bet') : Number.parseInt(ctx.args[0], 10);
    if (!Number.isFinite(bet) || bet < 10) return ctx.reply(statusPayload({ type: 'error', title: 'Invalid Bet', message: 'Minimum bet is 10.', ephemeral: true }));
    const acc = economyRepo.getAccount(ctx.guild.id, ctx.user.id);
    if (acc.cash < bet) return ctx.reply(statusPayload({ type: 'error', title: 'Insufficient Cash', message: 'Not enough cash on hand.', ephemeral: true }));

    const reels = [SYMBOLS[crypto.randomInt(0, SYMBOLS.length)], SYMBOLS[crypto.randomInt(0, SYMBOLS.length)], SYMBOLS[crypto.randomInt(0, SYMBOLS.length)]];
    let mult = 0;
    if (reels[0] === reels[1] && reels[1] === reels[2]) mult = reels[0] === '7️⃣' ? 5 : 3;
    else if (reels[0] === reels[1] || reels[1] === reels[2] || reels[0] === reels[2]) mult = 1.5;

    const net = mult > 0 ? Math.floor(bet * mult) - bet : -bet;
    const updated = economyRepo.adjustCash(ctx.guild.id, ctx.user.id, net, 'slots', reels.join(' '));
    const sym = getConfig().economy.currencySymbol;
    return ctx.reply(statusPayload({
      type: net >= 0 ? 'success' : 'error',
      title: `Slots — [ ${reels.join(' | ')} ]`,
      message: net >= 0
        ? `Matched! Net profit: **+${formatCurrency(net, sym)}**\n**Cash:** ${formatCurrency(updated.cash, sym)}`
        : `No match. Lost **${formatCurrency(bet, sym)}**.\n**Cash:** ${formatCurrency(updated.cash, sym)}`,
    }));
  },
};
