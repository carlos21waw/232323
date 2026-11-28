import { SlashCommandBuilder } from 'discord.js';
import { COMMAND_CATEGORIES, PERMISSION_LEVELS } from '../../../shared/constants/index.js';
import { staffRepo } from '../../database/repositories/staffRepo.js';
import { auditService } from '../../services/logging/auditService.js';
import { statusPayload } from '../../embeds/builders/v2Builder.js';

export default {
  name: 'botunbl',
  description: 'Remove a bot access blacklist from a user.',
  category: COMMAND_CATEGORIES.MODERATION,
  usage: '-botunbl <@user|id>',
  minLevel: PERMISSION_LEVELS.MANAGEMENT,
  cooldown: 3,
  slash: new SlashCommandBuilder()
    .setName('botunbl')
    .setDescription('Remove a bot access blacklist from a user.')
    .addUserOption((o) => o.setName('user').setDescription('User to unblacklist').setRequired(true)),
  async execute(ctx) {
    const target = await ctx.getUser(0, 'user');
    if (!target) return ctx.reply(statusPayload({ type: 'error', title: 'Missing User', message: 'Provide a valid user.', ephemeral: true }));
    const ok = staffRepo.removeBlacklist({ guildId: ctx.guild.id, userId: target.id, type: 'bot', removedBy: ctx.user.id });
    if (!ok) return ctx.reply(statusPayload({ type: 'warning', title: 'Not Blacklisted', message: `<@${target.id}> is not bot-blacklisted.` }));
    await auditService.log(ctx.client, { guildId: ctx.guild.id, actorId: ctx.user.id, action: 'bot_blacklist_remove', targetId: target.id });
    return ctx.reply(statusPayload({ type: 'success', title: 'Bot Blacklist Removed', message: `<@${target.id}> can now use WVRP bot commands again.` }));
  },
};
