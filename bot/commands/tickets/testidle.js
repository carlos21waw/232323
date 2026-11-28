import { SlashCommandBuilder } from 'discord.js';
import { COMMAND_CATEGORIES, PERMISSION_LEVELS } from '../../../shared/constants/index.js';
import { ticketRepo } from '../../database/repositories/ticketRepo.js';
import { buildIdleWarningPayload } from '../../embeds/panels/ticketPanels.js';
import { statusPayload } from '../../embeds/builders/v2Builder.js';
import { parseDurationMs, formatDuration } from '../../utils/formatters.js';

export default {
  name: 'testidle',
  description: 'Send or test an inactive ticket warning in the current ticket channel.',
  category: COMMAND_CATEGORIES.TICKETS,
  usage: '-testidle [time]',
  minLevel: PERMISSION_LEVELS.STAFF,
  cooldown: 3,
  slash: new SlashCommandBuilder()
    .setName('testidle')
    .setDescription('Send an inactive ticket warning in the current ticket channel.')
    .addStringOption((o) => o.setName('time').setDescription('Idle duration label (e.g. 24h, 30m)').setRequired(false)),
  async execute(ctx) {
    const ticket = ticketRepo.getByChannelId(ctx.channel.id);
    if (!ticket) {
      return ctx.reply(statusPayload({ type: 'error', title: 'Not a Ticket Channel', message: 'Run this command inside an active ticket channel.', ephemeral: true }));
    }
    const rawTime = ctx.isSlash ? ctx.getString('time') : ctx.args[0];
    const parsedMs = parseDurationMs(rawTime || '24h') || 86400000;
    ticketRepo.markIdleWarned(ticket.id);
    await ctx.channel.send(buildIdleWarningPayload(ticket, formatDuration(parsedMs)));
    if (ctx.isSlash) {
      await ctx.reply(statusPayload({ type: 'success', title: 'Idle Warning Posted', message: 'Posted inactive ticket warning.', ephemeral: true }));
    }
  },
};
