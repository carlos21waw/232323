import { SlashCommandBuilder } from 'discord.js';
import { COMMAND_CATEGORIES, PERMISSION_LEVELS } from '../../../shared/constants/index.js';
import { economyRepo } from '../../database/repositories/economyRepo.js';
import { getConfig } from '../../config/index.js';
import { statusPayload } from '../../embeds/builders/v2Builder.js';
import { formatCurrency } from '../../utils/formatters.js';

export default {
  name: 'balance',
  description: 'Check your or another member’s WVRP cash and bank balance.',
  category: COMMAND_CATEGORIES.ECONOMY,
  aliases: ['bal'],
  usage: '-balance [@user]',
  minLevel: PERMISSION_LEVELS.MEMBER,
  cooldown: 2,
  slash: new SlashCommandBuilder()
    .setName('balance')
    .setDescription('Check your or another member’s WVRP balance.')
    .addUserOption((o) => o.setName('user').setDescription('Member to inspect').setRequired(false)),
  async execute(ctx) {
    const target = (await ctx.getUser(0, 'user')) || ctx.user;
    const acc = economyRepo.getAccount(ctx.guild.id, target.id);
    const sym = getConfig().economy.currencySymbol;
    return ctx.reply(statusPayload({
      type: 'info',
      title: `Balance — ${target.tag}`,
      message: [
        `**Cash:** ${formatCurrency(acc.cash, sym)}`,
        `**Bank:** ${formatCurrency(acc.bank, sym)}`,
        `**Net Worth:** ${formatCurrency(acc.cash + acc.bank, sym)}`,
      ].join('\n'),
    }));
  },
};
