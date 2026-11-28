import { SlashCommandBuilder } from 'discord.js';
import { COMMAND_CATEGORIES, PERMISSION_LEVELS } from '../../../shared/constants/index.js';
import { staffAnalyticsService } from '../../services/moderation/staffAnalyticsService.js';
import { buildStaffLeaderboardV2Payload } from '../../embeds/panels/staffPanels.js';
import { statusPayload } from '../../embeds/builders/v2Builder.js';

export default {
  name: 'staffleaderboard',
  aliases: ['sleaderboard', 'stafflb'],
  description: 'View the composite WVRP staff performance leaderboard across shifts, tickets, and commendations.',
  category: COMMAND_CATEGORIES.STAFF,
  usage: '/staffleaderboard [period]',
  minLevel: PERMISSION_LEVELS.STAFF,
  cooldown: 10,
  slash: new SlashCommandBuilder()
    .setName('staffleaderboard')
    .setDescription('View the WVRP staff composite performance leaderboard.')
    .addStringOption((o) =>
      o.setName('period')
        .setDescription('Time period')
        .setRequired(false)
        .addChoices(
          { name: 'Last 7 Days', value: 'week' },
          { name: 'Last 30 Days', value: 'month' },
          { name: 'All Time', value: 'all' },
        )
    ),
  async execute(ctx) {
    if (!ctx.guild) {
      return ctx.reply(statusPayload({ type: 'error', title: 'Guild Only', message: 'This command must be run inside a server.', ephemeral: true }));
    }
    const rawPeriod = (ctx.isSlash ? ctx.getString('period') : ctx.args[0])?.toLowerCase() || 'month';
    const period = ['week', 'month', 'all'].includes(rawPeriod) ? rawPeriod : 'month';
    const labelMap = { week: 'Last 7 Days', month: 'Last 30 Days', all: 'All Time' };

    const rows = staffAnalyticsService.getLeaderboard(ctx.guild.id, period, 10);
    return ctx.reply(buildStaffLeaderboardV2Payload(rows, labelMap[period]));
  },
};
