import { SlashCommandBuilder } from 'discord.js';
import { COMMAND_CATEGORIES, PERMISSION_LEVELS } from '../../../shared/constants/index.js';
import { buildTicketLauncherPayload } from '../../embeds/panels/ticketPanels.js';

export default {
  name: 'ticketpanel',
  description: 'Post the official WVRP support ticket launcher panel.',
  category: COMMAND_CATEGORIES.TICKETS,
  aliases: ['tp'],
  usage: '-ticketpanel',
  minLevel: PERMISSION_LEVELS.MANAGEMENT,
  cooldown: 5,
  slash: new SlashCommandBuilder()
    .setName('ticketpanel')
    .setDescription('Post the official WVRP support ticket launcher panel.'),
  async execute(ctx) {
    await ctx.channel.send(buildTicketLauncherPayload());
    if (ctx.isSlash) {
      const { statusPayload } = await import('../../embeds/builders/v2Builder.js');
      await ctx.reply(statusPayload({ type: 'success', title: 'Panel Posted', message: 'WVRP Ticket Panel posted in this channel.', ephemeral: true }));
    }
  },
};
