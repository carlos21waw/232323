import { SlashCommandBuilder } from 'discord.js';
import { COMMAND_CATEGORIES, PERMISSION_LEVELS } from '../../../shared/constants/index.js';
import { staffAnalyticsService } from '../../services/moderation/staffAnalyticsService.js';
import { buildStaffReportPayload } from '../../embeds/panels/staffPanels.js';
import { statusPayload } from '../../embeds/builders/v2Builder.js';

export default {
  name: 'staffreport',
  aliases: ['sreport'],
  description: 'Generate an executive Management report of WVRP staff roster, shifts, and discipline.',
  category: COMMAND_CATEGORIES.STAFF,
  usage: '/staffreport [days]',
  minLevel: PERMISSION_LEVELS.MANAGEMENT,
  cooldown: 15,
  slash: new SlashCommandBuilder()
    .setName('staffreport')
    .setDescription('Generate an executive Management staff report.')
    .addIntegerOption((o) => o.setName('days').setDescription('Reporting window in days (7-180)').setMinValue(7).setMaxValue(180).setRequired(false)),
  async execute(ctx) {
    if (!ctx.guild) {
      return ctx.reply(statusPayload({ type: 'error', title: 'Guild Only', message: 'This command must be run inside a server.', ephemeral: true }));
    }
    const daysRaw = ctx.isSlash ? ctx.getInteger('days') : Number.parseInt(ctx.args[0], 10);
    const days = Number.isFinite(daysRaw) && daysRaw >= 7 && daysRaw <= 180 ? daysRaw : 30;
    const report = staffAnalyticsService.generateGuildStaffReport(ctx.guild.id, days);
    return ctx.reply(buildStaffReportPayload(report));
  },
};
