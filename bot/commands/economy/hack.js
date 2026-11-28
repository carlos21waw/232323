import crypto from 'node:crypto';
import { SlashCommandBuilder } from 'discord.js';
import { COMMAND_CATEGORIES, PERMISSION_LEVELS } from '../../../shared/constants/index.js';
import { economyRepo } from '../../database/repositories/economyRepo.js';
import { getConfig } from '../../config/index.js';
import { statusPayload } from '../../embeds/builders/v2Builder.js';
import { formatCurrency, formatDuration } from '../../utils/formatters.js';

export default {
  name: 'hack',
  description: 'Run a high-risk simulated cyber heist for cash rewards.',
  category: COMMAND_CATEGORIES.ECONOMY,
  usage: '-hack',
  minLevel: PERMISSION_LEVELS.MEMBER,
  cooldown: 5,
  slash: new SlashCommandBuilder().setName('hack').setDescription('Attempt a simulated cyber heist for Mountaineer Bucks.'),
  async execute(ctx) {
    const acc = economyRepo.getAccount(ctx.guild.id, ctx.user.id);
    const cooldownMs = 900000;
    const elapsed = Date.now() - (acc.last_hack_at || 0);
    if (elapsed < cooldownMs) {
      return ctx.reply(statusPayload({ type: 'warning', title: 'Cooldown Active', message: `Wait **${formatDuration(cooldownMs - elapsed)}** before running another hack.`, ephemeral: true }));
    }
    economyRepo.updateCooldown(ctx.guild.id, ctx.user.id, 'last_hack_at');
    const sym = getConfig().economy.currencySymbol;
    if (crypto.randomInt(0, 100) < 50) {
      const reward = crypto.randomInt(150, 600);
      economyRepo.adjustCash(ctx.guild.id, ctx.user.id, reward, 'hack_win', 'Cyber heist payout');
      return ctx.reply(statusPayload({ type: 'success', title: 'Heist Successful', message: `Bypassed security and earned **${formatCurrency(reward, sym)}**!` }));
    }
    const penalty = Math.min(acc.cash, crypto.randomInt(100, 300));
    if (penalty > 0) economyRepo.adjustCash(ctx.guild.id, ctx.user.id, -penalty, 'hack_fail', 'Trace penalty');
    return ctx.reply(statusPayload({ type: 'error', title: 'Trace Detected!', message: `Security traced your attempt and fined you **${formatCurrency(penalty, sym)}**.` }));
  },
};
