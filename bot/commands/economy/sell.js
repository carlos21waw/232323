import { SlashCommandBuilder } from 'discord.js';
import { COMMAND_CATEGORIES, PERMISSION_LEVELS } from '../../../shared/constants/index.js';
import { economyRepo } from '../../database/repositories/economyRepo.js';
import { getConfig } from '../../config/index.js';
import { statusPayload } from '../../embeds/builders/v2Builder.js';
import { formatCurrency } from '../../utils/formatters.js';

export default {
  name: 'sell',
  description: 'Sell an item from your WVRP inventory.',
  category: COMMAND_CATEGORIES.ECONOMY,
  usage: '-sell <item_key> [quantity]',
  minLevel: PERMISSION_LEVELS.MEMBER,
  cooldown: 2,
  slash: new SlashCommandBuilder()
    .setName('sell')
    .setDescription('Sell an item from your inventory.')
    .addStringOption((o) => o.setName('item').setDescription('Inventory item key').setRequired(true))
    .addIntegerOption((o) => o.setName('quantity').setDescription('Quantity').setRequired(false).setMinValue(1).setMaxValue(50)),
  async execute(ctx) {
    const itemKey = ctx.isSlash ? ctx.getString('item') : ctx.args[0];
    const qty = (ctx.isSlash ? ctx.getInteger('quantity') : Number.parseInt(ctx.args[1], 10)) || 1;
    if (!itemKey || qty < 1) return ctx.reply(statusPayload({ type: 'error', title: 'Invalid Sale', message: 'Usage: `-sell <item_key> [quantity]`', ephemeral: true }));

    const res = economyRepo.sellItem(ctx.guild.id, ctx.user.id, itemKey, qty);
    const sym = getConfig().economy.currencySymbol;
    if (!res.ok) return ctx.reply(statusPayload({ type: 'error', title: 'Sale Failed', message: res.error, ephemeral: true }));

    return ctx.reply(statusPayload({
      type: 'success',
      title: 'Item Sold',
      message: `Sold **${qty}x ${res.item?.name || itemKey}** for **${formatCurrency(res.payout, sym)}**.\n**Cash:** ${formatCurrency(res.account.cash, sym)}`,
    }));
  },
};
