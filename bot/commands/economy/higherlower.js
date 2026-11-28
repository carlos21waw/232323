import crypto from 'node:crypto';
import { SlashCommandBuilder } from 'discord.js';
import { COMMAND_CATEGORIES, PERMISSION_LEVELS } from '../../../shared/constants/index.js';
import { economyRepo } from '../../database/repositories/economyRepo.js';
import { getConfig } from '../../config/index.js';
import { statusPayload } from '../../embeds/builders/v2Builder.js';
import { formatCurrency } from '../../utils/formatters.js';

export default {
  name: 'higherlower',
  description: 'Guess whether the next number (1–100) is higher or lower than the drawn card.',
  category: COMMAND_CATEGORIES.ECONOMY,
  aliases: ['hl'],
  usage: '-higherlower <higher|lower> <bet>',
  minLevel: PERMISSION_LEVELS.MEMBER,
  cooldown: 2,
  slash: new SlashCommandBuilder()
    .setName('higherlower')
    .setDescription('Guess whether the secret number (1-100) is higher or lower than the base.')
    .addStringOption((o) => o.setName('guess').setDescription('Higher or Lower').setRequired(true).addChoices({ name: 'Higher', value: 'higher' }, { name: 'Lower', value: 'lower' }))
    .addIntegerOption((o) => o.setName('bet').setDescription('Bet amount').setRequired(true).setMinValue(10).setMaxValue(25000)),
  async execute(ctx) {
    const guess = (ctx.isSlash ? ctx.getString('guess') : ctx.args[0])?.toLowerCase();
    const bet = ctx.isSlash ? ctx.getInteger('bet') : Number.parseInt(ctx.args[1], 10);
    if (!['higher', 'lower'].includes(guess) || !Number.isFinite(bet) || bet < 10) {
      return ctx.reply(statusPayload({ type: 'error', title: 'Invalid Arguments', message: 'Usage: `-higherlower <higher|lower> <bet>`', ephemeral: true }));
    }
    const acc = economyRepo.getAccount(ctx.guild.id, ctx.user.id);
    if (acc.cash < bet) return ctx.reply(statusPayload({ type: 'error', title: 'Insufficient Cash', message: 'Not enough cash on hand.', ephemeral: true }));

    const base = crypto.randomInt(20, 81);
    const next = crypto.randomInt(1, 101);
    const won = (guess === 'higher' && next > base) || (guess === 'lower' && next < base);
    const delta = next === base ? 0 : (won ? bet : -bet);
    const updated = delta !== 0 ? economyRepo.adjustCash(ctx.guild.id, ctx.user.id, delta, 'higherlower', `${base}->${next}`) : acc;
    const sym = getConfig().economy.currencySymbol;
    return ctx.reply(statusPayload({
      type: delta > 0 ? 'success' : delta < 0 ? 'error' : 'info',
      title: `Higher/Lower — Base: ${base} → Drawn: ${next}`,
      message: delta === 0
        ? `Exact match! Bet returned.`
        : `${won ? 'Correct! Won' : 'Wrong! Lost'} **${formatCurrency(Math.abs(delta), sym)}**.\n**Cash:** ${formatCurrency(updated.cash, sym)}`,
    }));
  },
};
