import { SlashCommandBuilder } from 'discord.js';
import { COMMAND_CATEGORIES, PERMISSION_LEVELS } from '../../../shared/constants/index.js';
import { staffRepo } from '../../database/repositories/staffRepo.js';
import { auditService } from '../../services/logging/auditService.js';
import { statusPayload } from '../../embeds/builders/v2Builder.js';

export default {
  name: 'gunban',
  description: 'Remove a global ban from a user.',
  category: COMMAND_CATEGORIES.MODERATION,
  usage: '-gunban <@user|id>',
  minLevel: PERMISSION_LEVELS.MANAGEMENT,
  cooldown: 5,
  slash: new SlashCommandBuilder()
    .setName('gunban')
    .setDescription('Remove a global ban from a user.')
    .addUserOption((o) => o.setName('user').setDescription('User to globally unban').setRequired(true)),
  async execute(ctx) {
    const target = await ctx.getUser(0, 'user');
    if (!target) return ctx.reply(statusPayload({ type: 'error', title: 'Missing User', message: 'Provide a valid user.', ephemeral: true }));

    const removed = staffRepo.removeBlacklist({ guildId: ctx.guild.id, userId: target.id, type: 'gban', removedBy: ctx.user.id });
    await ctx.guild.members.unban(target.id, `WVRP Global Unban by ${ctx.user.tag}`).catch(() => null);

    if (!removed) {
      return ctx.reply(statusPayload({ type: 'warning', title: 'Not Globally Banned', message: `No active global ban record found for <@${target.id}>.` }));
    }

    await auditService.log(ctx.client, { guildId: ctx.guild.id, actorId: ctx.user.id, action: 'global_unban', targetId: target.id });
    return ctx.reply(statusPayload({ type: 'success', title: 'Global Ban Removed', message: `Removed global ban for <@${target.id}>.` }));
  },
};
