import { SlashCommandBuilder } from 'discord.js';
import { COMMAND_CATEGORIES, PERMISSION_LEVELS } from '../../../shared/constants/index.js';
import { staffRepo } from '../../database/repositories/staffRepo.js';
import { auditService } from '../../services/logging/auditService.js';
import { statusPayload } from '../../embeds/builders/v2Builder.js';

export default {
  name: 'botbl',
  description: 'Blacklist a user from using WVRP bot commands.',
  category: COMMAND_CATEGORIES.MODERATION,
  usage: '-botbl <@user|id> [reason]',
  minLevel: PERMISSION_LEVELS.MANAGEMENT,
  cooldown: 3,
  slash: new SlashCommandBuilder()
    .setName('botbl')
    .setDescription('Blacklist a user from using WVRP bot commands.')
    .addUserOption((o) => o.setName('user').setDescription('User to blacklist').setRequired(true))
    .addStringOption((o) => o.setName('reason').setDescription('Reason').setRequired(false)),
  async execute(ctx) {
    const target = await ctx.getUser(0, 'user');
    if (!target) return ctx.reply(statusPayload({ type: 'error', title: 'Missing User', message: 'Provide a valid user.', ephemeral: true }));
    const reason = (ctx.isSlash ? ctx.getString('reason') : ctx.getRestText(1)) || 'Bot blacklist issued by Management.';
    const res = staffRepo.addBlacklist({ guildId: ctx.guild.id, userId: target.id, type: 'bot', reason, issuerId: ctx.user.id });
    if (!res.ok) return ctx.reply(statusPayload({ type: 'warning', title: 'Already Blacklisted', message: res.error }));
    await auditService.log(ctx.client, { guildId: ctx.guild.id, actorId: ctx.user.id, action: 'bot_blacklist_add', targetId: target.id, details: { reason } });
    return ctx.reply(statusPayload({ type: 'success', title: 'Bot Blacklist Added', message: `<@${target.id}> is now restricted from using WVRP bot commands.` }));
  },
};
