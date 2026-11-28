import { SlashCommandBuilder } from 'discord.js';
import { COMMAND_CATEGORIES, PERMISSION_LEVELS } from '../../../shared/constants/index.js';
import { ticketRepo } from '../../database/repositories/ticketRepo.js';
import { auditService } from '../../services/logging/auditService.js';
import { statusPayload } from '../../embeds/builders/v2Builder.js';

export default {
  name: 'ticketunbl',
  description: 'Remove a user from the ticket blacklist.',
  category: COMMAND_CATEGORIES.TICKETS,
  usage: '-ticketunbl <@user|id>',
  minLevel: PERMISSION_LEVELS.STAFF,
  cooldown: 3,
  slash: new SlashCommandBuilder()
    .setName('ticketunbl')
    .setDescription('Remove a user from the ticket blacklist.')
    .addUserOption((o) => o.setName('user').setDescription('User to unblock').setRequired(true)),
  async execute(ctx) {
    const target = await ctx.getUser(0, 'user');
    if (!target) {
      return ctx.reply(statusPayload({ type: 'error', title: 'Missing User', message: 'Specify a valid user to unblacklist.', ephemeral: true }));
    }
    const removed = ticketRepo.unblacklistUser(ctx.guild.id, target.id);
    if (!removed) {
      return ctx.reply(statusPayload({ type: 'warning', title: 'Not Blacklisted', message: `<@${target.id}> is not currently blacklisted from tickets.`, ephemeral: true }));
    }
    await auditService.log(ctx.client, {
      guildId: ctx.guild.id,
      actorId: ctx.user.id,
      action: 'ticket_blacklist_remove',
      targetId: target.id,
    });
    return ctx.reply(statusPayload({
      type: 'success',
      title: 'Ticket Blacklist Removed',
      message: `<@${target.id}> may now open support tickets again.`,
    }));
  },
};
