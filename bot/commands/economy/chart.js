import { SlashCommandBuilder } from 'discord.js';
import { COMMAND_CATEGORIES, PERMISSION_LEVELS } from '../../../shared/constants/index.js';
import { economyService } from '../../services/economy/economyService.js';
import { statusPayload } from '../../embeds/builders/v2Builder.js';

export default {
  name: 'chart',
  description: 'View real-time crypto market prices from CoinGecko.',
  category: COMMAND_CATEGORIES.ECONOMY,
  usage: '-chart [coin_id]',
  minLevel: PERMISSION_LEVELS.MEMBER,
  cooldown: 10,
  slash: new SlashCommandBuilder()
    .setName('chart')
    .setDescription('Fetch live real-world crypto market prices via CoinGecko.')
    .addStringOption((o) => o.setName('coin').setDescription('CoinGecko ID (e.g. bitcoin, ethereum, solana)').setRequired(false)),
  async execute(ctx) {
    await ctx.defer();
    const coin = ctx.isSlash ? ctx.getString('coin') : ctx.args[0];
    const list = coin ? [coin] : ['bitcoin', 'ethereum', 'solana'];
    const res = await economyService.fetchRealCryptoMarket(list);
    if (!res.ok) {
      return ctx.reply(statusPayload({ type: 'warning', title: 'Market Data Unavailable', message: res.error }));
    }
    const entries = Object.entries(res.prices);
    if (entries.length === 0) {
      return ctx.reply(statusPayload({ type: 'warning', title: 'Coin Not Found', message: 'No matching asset returned by CoinGecko.' }));
    }
    const body = entries.map(([id, info]) => {
      const chg = typeof info.usd_24h_change === 'number' ? `${info.usd_24h_change >= 0 ? '+' : ''}${info.usd_24h_change.toFixed(2)}%` : 'N/A';
      return `• **${id.toUpperCase()}**: **$${Number(info.usd).toLocaleString('en-US')}** (24h: \`${chg}\`)`;
    }).join('\n');
    return ctx.reply(statusPayload({ type: 'info', title: 'Live Market Chart (CoinGecko)', message: body }));
  },
};
