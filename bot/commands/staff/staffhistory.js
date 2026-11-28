import { SlashCommandBuilder } from 'discord.js';
import { COMMAND_CATEGORIES, PERMISSION_LEVELS } from '../../../shared/constants/index.js';
import { staffAnalyticsService } from '../../services/moderation/staffAnalyticsService.js';
import { buildStaffHistoryPayload } from '../../embeds/panels/staffPanels.js';
import { statusPayload } from '../../embeds/builders/v2Builder.js';

export default {
  name: 'staffhistory',
  aliases: ['shistory'],
  description: 'View disciplinary, promotion, and LOA service history for a WVRP staff member.',
  category: COMMAND_CATEGORIES.STAFF,
  usage: '/staffhistory [user]',
  minLevel: PERMISSION_LEVELS.STAFF,
  cooldown: 5,
  slash: new SlashCommandBuilder()
    .setName('staffhistory')
    .setDescription('View disciplinary, promotion, and LOA history for a staff member.')
    .addUserOption((o) => o.setName('user').setDescription('Target staff member (defaults to yourself)').setRequired(false)),
  async execute(ctx) {
    const target = (await ctx.getUser(0, 'user')) || ctx.user;
    if (!ctx.guild) {
      return ctx.reply(statusPayload({ type: 'error', title: 'Guild Only', message: 'This command must be run inside a server.', ephemeral: true }));
    }
    const profile = staffAnalyticsService.getStaffProfile(ctx.guild.id, target.id, {
      includePrivateNotes: false,
    });
    return ctx.reply(buildStaffHistoryPayload(target.id, profile));
  },
};
