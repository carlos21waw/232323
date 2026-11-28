import { SlashCommandBuilder } from 'discord.js';
import { COMMAND_CATEGORIES, PERMISSION_LEVELS } from '../../../shared/constants/index.js';
import { staffAnalyticsService } from '../../services/moderation/staffAnalyticsService.js';
import { buildStaffActivityPayload } from '../../embeds/panels/staffPanels.js';
import { statusPayload } from '../../embeds/builders/v2Builder.js';

export default {
  name: 'staffactivity',
  aliases: ['sactivity'],
  description: 'View shift activity, ER:LC playtime, and inactivity status for a staff member.',
  category: COMMAND_CATEGORIES.STAFF,
  usage: '/staffactivity [user] [days]',
  minLevel: PERMISSION_LEVELS.STAFF,
  cooldown: 5,
  slash: new SlashCommandBuilder()
    .setName('staffactivity')
    .setDescription('View shift activity and ER:LC playtime for a staff member.')
    .addUserOption((o) => o.setName('user').setDescription('Target staff member (defaults to yourself)').setRequired(false))
    .addIntegerOption((o) => o.setName('days').setDescription('Activity window in days (1-180)').setMinValue(1).setMaxValue(180).setRequired(false)),
  async execute(ctx) {
    const target = (await ctx.getUser(0, 'user')) || ctx.user;
    const daysRaw = ctx.isSlash ? ctx.getInteger('days') : Number.parseInt(ctx.args[1], 10);
    const daysWindow = Number.isFinite(daysRaw) && daysRaw >= 1 && daysRaw <= 180 ? daysRaw : 30;
    if (!ctx.guild) {
      return ctx.reply(statusPayload({ type: 'error', title: 'Guild Only', message: 'This command must be run inside a server.', ephemeral: true }));
    }
    const profile = staffAnalyticsService.getStaffProfile(ctx.guild.id, target.id, {
      includePrivateNotes: false,
      daysWindow,
    });
    return ctx.reply(buildStaffActivityPayload(profile));
  },
};
