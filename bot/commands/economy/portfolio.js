import { SlashCommandBuilder } from 'discord.js';
import { COMMAND_CATEGORIES, PERMISSION_LEVELS } from '../../../shared/constants/index.js';
import { economyRepo } from '../../database/repositories/economyRepo.js';
import { getConfig } from '../../config/index.js';
import { statusPayload } from '../../embeds/builders/v2Builder.js';
import { formatCurrency } from '../../utils/formatters.js';

export default {
  name: 'portfolio',
  description: 'View your WVRP balances and owned shop inventory.',
  category: COMMAND_CATEGORIES.ECONOMY,
  aliases: ['inv', 'inventory'],
  usage: '-portfolio [@user]',
  minLevel: PERMISSION_LEVELS.MEMBER,
  cooldown: 3,
  slash: new SlashCommandBuilder()
    .setName('portfolio')
    .setDescription('View your WVRP economy balances and inventory.')
    .addUserOption((o) => o.setName('user').setDescription('Member to view').setRequired(false)),
  async execute(ctx) {
    const target = (await ctx.getUser(0, 'user')) || ctx.user;
    const acc = economyRepo.getAccount(ctx.guild.id, target.id);
    const inv = economyRepo.getInventory(ctx.guild.id, target.id);
    const sym = getConfig().economy.currencySymbol;
    const invText = inv.length
      ? inv.map((i) => `• **${i.name || i.item_key}** x${i.quantity}`).join('\n')
      : '*Inventory is empty.*';

    return ctx.reply(statusPayload({
      type: 'info',
      title: `Portfolio — ${target.tag}`,
      message: [
        `**Cash:** ${formatCurrency(acc.cash, sym)} | **Bank:** ${formatCurrency(acc.bank, sym)}`,
        '',
        '**Inventory:**',
        invText,
      ].join('\n'),
    }));
  },
};
