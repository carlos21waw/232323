import { SlashCommandBuilder } from 'discord.js';
import { COMMAND_CATEGORIES, PERMISSION_LEVELS } from '../../../shared/constants/index.js';
import { statusPayload } from '../../embeds/builders/v2Builder.js';
import { auditService } from '../../services/logging/auditService.js';

export default {
  name: 'purge',
  description: 'Bulk-delete between 1 and 100 recent messages in the current channel.',
  category: COMMAND_CATEGORIES.UTILITY,
  aliases: ['clear'],
  usage: '-purge <amount>',
  minLevel: PERMISSION_LEVELS.STAFF,
  cooldown: 3,
  slash: new SlashCommandBuilder()
    .setName('purge')
    .setDescription('Bulk-delete recent messages (1-100).')
    .addIntegerOption((o) => o.setName('amount').setDescription('Number of messages to delete').setRequired(true).setMinValue(1).setMaxValue(100)),
  async execute(ctx) {
    const amount = ctx.isSlash ? ctx.getInteger('amount') : Number.parseInt(ctx.args[0], 10);
    if (!Number.isFinite(amount) || amount < 1 || amount > 100) {
      return ctx.reply(statusPayload({ type: 'error', title: 'Invalid Amount', message: 'Provide an integer between 1 and 100.', ephemeral: true }));
    }

    if (ctx.isPrefix) {
      await ctx.message.delete().catch(() => null);
    }
    const deleted = await ctx.channel.bulkDelete(amount, true);
    await auditService.log(ctx.client, {
      guildId: ctx.guild.id,
      actorId: ctx.user.id,
      action: 'channel_purge',
      details: { channelId: ctx.channel.id, deletedCount: deleted.size },
    });

    if (ctx.isSlash) {
      return ctx.reply(statusPayload({ type: 'success', title: 'Messages Purged', message: `Deleted **${deleted.size}** message(s).`, ephemeral: true }));
    }
    const notice = await ctx.channel.send(statusPayload({ type: 'success', title: 'Messages Purged', message: `Deleted **${deleted.size}** message(s).` }));
    setTimeout(() => notice.delete().catch(() => null), 4000);
  },
};
