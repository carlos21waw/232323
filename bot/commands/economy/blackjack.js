import crypto from 'node:crypto';
import { SlashCommandBuilder } from 'discord.js';
import { COMMAND_CATEGORIES, PERMISSION_LEVELS } from '../../../shared/constants/index.js';
import { economyRepo } from '../../database/repositories/economyRepo.js';
import { getConfig } from '../../config/index.js';
import { statusPayload } from '../../embeds/builders/v2Builder.js';
import { formatCurrency } from '../../utils/formatters.js';

function drawCard() {
  const ranks = ['2', '3', '4', '5', '6', '7', '8', '9', '10', 'J', 'Q', 'K', 'A'];
  return ranks[crypto.randomInt(0, ranks.length)];
}
function scoreHand(hand) {
  let total = 0;
  let aces = 0;
  for (const r of hand) {
    if (r === 'A') { total += 11; aces += 1; }
    else if (['K', 'Q', 'J'].includes(r)) total += 10;
    else total += Number(r);
  }
  while (total > 21 && aces > 0) { total -= 10; aces -= 1; }
  return total;
}

export default {
  name: 'blackjack',
  description: 'Play a hand of Blackjack against the WVRP dealer.',
  category: COMMAND_CATEGORIES.ECONOMY,
  aliases: ['bj'],
  usage: '-blackjack <bet>',
  minLevel: PERMISSION_LEVELS.MEMBER,
  cooldown: 3,
  slash: new SlashCommandBuilder()
    .setName('blackjack')
    .setDescription('Play a hand of Blackjack.')
    .addIntegerOption((o) => o.setName('bet').setDescription('Bet amount').setRequired(true).setMinValue(10).setMaxValue(25000)),
  async execute(ctx) {
    const bet = ctx.isSlash ? ctx.getInteger('bet') : Number.parseInt(ctx.args[0], 10);
    if (!Number.isFinite(bet) || bet < 10) return ctx.reply(statusPayload({ type: 'error', title: 'Invalid Bet', message: 'Minimum bet is 10.', ephemeral: true }));
    const acc = economyRepo.getAccount(ctx.guild.id, ctx.user.id);
    if (acc.cash < bet) return ctx.reply(statusPayload({ type: 'error', title: 'Insufficient Cash', message: 'Not enough cash on hand.', ephemeral: true }));

    const player = [drawCard(), drawCard()];
    const dealer = [drawCard(), drawCard()];
    while (scoreHand(player) < 16) player.push(drawCard());
    while (scoreHand(dealer) < 17) dealer.push(drawCard());

    const pScore = scoreHand(player);
    const dScore = scoreHand(dealer);
    let delta = 0;
    let outcome = 'Push (Tie)';
    let type = 'info';

    if (pScore > 21) { delta = -bet; outcome = 'Bust — Dealer Wins'; type = 'error'; }
    else if (dScore > 21 || pScore > dScore) { delta = bet; outcome = 'You Win!'; type = 'success'; }
    else if (pScore < dScore) { delta = -bet; outcome = 'Dealer Wins'; type = 'error'; }

    const updated = delta !== 0 ? economyRepo.adjustCash(ctx.guild.id, ctx.user.id, delta, 'blackjack', outcome) : acc;
    const sym = getConfig().economy.currencySymbol;
    return ctx.reply(statusPayload({
      type,
      title: `Blackjack — ${outcome}`,
      message: [
        `**Your Hand:** ${player.join(', ')} (**${pScore}**)`,
        `**Dealer Hand:** ${dealer.join(', ')} (**${dScore}**)`,
        delta !== 0 ? `**Result:** ${delta > 0 ? '+' : '-'}${formatCurrency(Math.abs(delta), sym)}` : '**Result:** Bet returned',
        `**Cash:** ${formatCurrency(updated.cash, sym)}`,
      ].join('\n'),
    }));
  },
};
