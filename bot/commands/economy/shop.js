import { SlashCommandBuilder } from 'discord.js';
import { COMMAND_CATEGORIES, PERMISSION_LEVELS } from '../../../shared/constants/index.js';
import { economyRepo } from '../../database/repositories/economyRepo.js';
import { getConfig } from '../../config/index.js';
import { statusPayload } from '../../embeds/builders/v2Builder.js';
import { formatCurrency } from '../../utils/formatters.js';

export default {
  name: 'shop',
  description: 'Browse items available in the WVRP community shop.',
  category: COMMAND_CATEGORIES.ECONOMY,
  usage: '-shop',
  minLevel: PERMISSION_LEVELS.MEMBER,
  cooldown: 3,
  slash: new SlashCommandBuilder().setName('shop').setDescription('View items available in the WVRP shop.'),
  async execute(ctx) {
    const items = economyRepo.getShopItems(ctx.guild.id);
    const sym = getConfig().economy.currencySymbol;
    const body = items.map((it) => `• **${it.name}** (\`${it.item_key}\`) — **${formatCurrency(it.price, sym)}**\n  ↳ ${it.description} *(Sell: ${formatCurrency(it.sell_price, sym)})*`).join('\n');
    return ctx.reply(statusPayload({ type: 'info', title: 'WVRP Community Shop', message: body }));
  },
};
