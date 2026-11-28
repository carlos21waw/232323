import { SlashCommandBuilder } from 'discord.js';
import { COMMAND_CATEGORIES, PERMISSION_LEVELS } from '../../../shared/constants/index.js';
import { economyRepo } from '../../database/repositories/economyRepo.js';
import { auditService } from '../../services/logging/auditService.js';
import { getConfig } from '../../config/index.js';
import { statusPayload } from '../../embeds/builders/v2Builder.js';
import { formatCurrency } from '../../utils/formatters.js';

export default {
  name: 'eco',
  description: 'Management economy administration (add, remove, set, reset, help).',
  category: COMMAND_CATEGORIES.ECONOMY,
  usage: '/eco <add|remove|set|reset|help>',
  minLevel: PERMISSION_LEVELS.MANAGEMENT,
  cooldown: 2,
  slash: new SlashCommandBuilder()
    .setName('eco')
    .setDescription('Manage WVRP member economy balances.')
    .addSubcommand((s) => s.setName('add').setDescription('Add cash to a user.').addUserOption((o) => o.setName('user').setDescription('User').setRequired(true)).addIntegerOption((o) => o.setName('amount').setDescription('Amount').setRequired(true).setMinValue(1)))
    .addSubcommand((s) => s.setName('remove').setDescription('Remove cash from a user.').addUserOption((o) => o.setName('user').setDescription('User').setRequired(true)).addIntegerOption((o) => o.setName('amount').setDescription('Amount').setRequired(true).setMinValue(1)))
    .addSubcommand((s) => s.setName('set').setDescription('Set a user’s cash balance.').addUserOption((o) => o.setName('user').setDescription('User').setRequired(true)).addIntegerOption((o) => o.setName('amount').setDescription('Cash amount').setRequired(true).setMinValue(0)))
    .addSubcommand((s) => s.setName('reset').setDescription('Reset a user’s cash and bank to zero.').addUserOption((o) => o.setName('user').setDescription('User').setRequired(true)))
    .addSubcommand((s) => s.setName('help').setDescription('View economy admin command usage.')),
  async execute(ctx) {
    const sub = ctx.subcommand || 'help';
    const sym = getConfig().economy.currencySymbol;

    if (sub === 'help') {
      return ctx.reply(statusPayload({
        type: 'info',
        title: 'Economy Admin Help',
        message: '• `/eco add <user> <amount>`\n• `/eco remove <user> <amount>`\n• `/eco set <user> <amount>`\n• `/eco reset <user>`',
        ephemeral: true,
      }));
    }

    const target = await ctx.getUser(1, 'user');
    if (!target) return ctx.reply(statusPayload({ type: 'error', title: 'Missing User', message: 'Provide a valid Discord user.', ephemeral: true }));

    if (sub === 'reset') {
      const acc = economyRepo.setBalances(ctx.guild.id, target.id, 0, 0);
      await auditService.log(ctx.client, { guildId: ctx.guild.id, actorId: ctx.user.id, action: 'eco_reset', targetId: target.id });
      return ctx.reply(statusPayload({ type: 'success', title: 'Balance Reset', message: `Reset <@${target.id}>'s cash & bank to ${formatCurrency(acc.cash, sym)}.` }));
    }

    const amount = ctx.isSlash ? ctx.getInteger('amount') : Number.parseInt(ctx.args[2], 10);
    if (!Number.isFinite(amount) || amount < 0) {
      return ctx.reply(statusPayload({ type: 'error', title: 'Invalid Amount', message: 'Provide a valid non-negative integer.', ephemeral: true }));
    }

    let acc;
    if (sub === 'add') acc = economyRepo.adjustCash(ctx.guild.id, target.id, amount, 'admin_add', `Added by ${ctx.user.id}`);
    else if (sub === 'remove') acc = economyRepo.adjustCash(ctx.guild.id, target.id, -amount, 'admin_remove', `Removed by ${ctx.user.id}`);
    else if (sub === 'set') acc = economyRepo.setBalances(ctx.guild.id, target.id, amount);
    else return ctx.reply(statusPayload({ type: 'error', title: 'Unknown Subcommand', message: 'Use `/eco <add|remove|set|reset|help>`.', ephemeral: true }));

    await auditService.log(ctx.client, { guildId: ctx.guild.id, actorId: ctx.user.id, action: `eco_${sub}`, targetId: target.id, details: { amount } });
    return ctx.reply(statusPayload({
      type: 'success',
      title: `Economy Updated (${sub.toUpperCase()})`,
      message: `<@${target.id}> now has **${formatCurrency(acc.cash, sym)}** cash and **${formatCurrency(acc.bank, sym)}** bank.`,
    }));
  },
};
