import { SlashCommandBuilder } from 'discord.js';
import { COMMAND_CATEGORIES, PERMISSION_LEVELS } from '../../../shared/constants/index.js';
import { ticketRepo } from '../../database/repositories/ticketRepo.js';
import { auditService } from '../../services/logging/auditService.js';
import { statusPayload } from '../../embeds/builders/v2Builder.js';

export default {
  name: 'ticketbl',
  description: 'Block a user from opening support tickets.',
  category: COMMAND_CATEGORIES.TICKETS,
  usage: '-ticketbl <@user|id> [reason]',
  minLevel: PERMISSION_LEVELS.STAFF,
  cooldown: 3,
  slash: new SlashCommandBuilder()
    .setName('ticketbl')
    .setDescription('Block a user from opening support tickets.')
    .addUserOption((o) => o.setName('user').setDescription('User to blacklist').setRequired(true))
    .addStringOption((o) => o.setName('reason').setDescription('Reason for ticket blacklist').setRequired(false)),
  async execute(ctx) {
    const target = await ctx.getUser(0, 'user');
    if (!target) {
      return ctx.reply(statusPayload({ type: 'error', title: 'Missing User', message: 'Specify a valid Discord user to blacklist from tickets.', ephemeral: true }));
    }
    const reason = (ctx.isSlash ? ctx.getString('reason') : ctx.getRestText(1)) || 'No reason provided.';
    ticketRepo.blacklistUser(ctx.guild.id, target.id, reason, ctx.user.id);
    await auditService.log(ctx.client, {
      guildId: ctx.guild.id,
      actorId: ctx.user.id,
      action: 'ticket_blacklist_add',
      targetId: target.id,
      details: { reason },
    });
    return ctx.reply(statusPayload({
      type: 'success',
      title: 'Ticket Blacklist Updated',
      message: `<@${target.id}> has been blocked from opening WVRP tickets.\n**Reason:** ${reason}`,
    }));
  },
};
