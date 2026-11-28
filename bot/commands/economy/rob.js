import crypto from 'node:crypto';
import { SlashCommandBuilder } from 'discord.js';
import { COMMAND_CATEGORIES, PERMISSION_LEVELS } from '../../../shared/constants/index.js';
import { economyRepo } from '../../database/repositories/economyRepo.js';
import { getConfig } from '../../config/index.js';
import { statusPayload } from '../../embeds/builders/v2Builder.js';
import { formatCurrency, formatDuration } from '../../utils/formatters.js';

export default {
  name: 'rob',
  description: 'Attempt to rob cash from another member (risks a fine).',
  category: COMMAND_CATEGORIES.ECONOMY,
  usage: '-rob <@user>',
  minLevel: PERMISSION_LEVELS.MEMBER,
  cooldown: 5,
  slash: new SlashCommandBuilder()
    .setName('rob')
    .setDescription('Attempt to rob cash from another member.')
    .addUserOption((o) => o.setName('user').setDescription('Target member').setRequired(true)),
  async execute(ctx) {
    const target = await ctx.getUser(0, 'user');
    if (!target || target.bot || target.id === ctx.user.id) {
      return ctx.reply(statusPayload({ type: 'error', title: 'Invalid Target', message: 'Select a valid community member.', ephemeral: true }));
    }

    const attacker = economyRepo.getAccount(ctx.guild.id, ctx.user.id);
    const cooldownMs = 600000;
    const elapsed = Date.now() - (attacker.last_rob_at || 0);
    if (elapsed < cooldownMs) {
      return ctx.reply(statusPayload({ type: 'warning', title: 'Cooldown Active', message: `Wait **${formatDuration(cooldownMs - elapsed)}** before attempting another robbery.`, ephemeral: true }));
    }

    const victim = economyRepo.getAccount(ctx.guild.id, target.id);
    const sym = getConfig().economy.currencySymbol;
    if (victim.cash < 100) {
      return ctx.reply(statusPayload({ type: 'warning', title: 'Target Too Poor', message: `<@${target.id}> has less than ${formatCurrency(100, sym)} cash on hand.`, ephemeral: true }));
    }

    economyRepo.updateCooldown(ctx.guild.id, ctx.user.id, 'last_rob_at');
    const success = crypto.randomInt(0, 100) < 42;

    if (success) {
      const stolen = Math.max(25, Math.floor(victim.cash * (crypto.randomInt(15, 36) / 100)));
      economyRepo.adjustCash(ctx.guild.id, target.id, -stolen, 'robbed', `Robbed by ${ctx.user.id}`);
      economyRepo.adjustCash(ctx.guild.id, ctx.user.id, stolen, 'rob_gain', `Robbed ${target.id}`);
      return ctx.reply(statusPayload({ type: 'success', title: 'Robbery Succeeded', message: `You stole **${formatCurrency(stolen, sym)}** from <@${target.id}>!` }));
    } else {
      const fine = Math.min(attacker.cash, crypto.randomInt(80, 250));
      if (fine > 0) economyRepo.adjustCash(ctx.guild.id, ctx.user.id, -fine, 'rob_fine', 'Caught attempting robbery');
      return ctx.reply(statusPayload({ type: 'error', title: 'Caught by Troopers!', message: `Your robbery failed and you were fined **${formatCurrency(fine, sym)}**.` }));
    }
  },
};
