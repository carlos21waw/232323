import { SlashCommandBuilder } from 'discord.js';
import { COMMAND_CATEGORIES, PERMISSION_LEVELS } from '../../../shared/constants/index.js';
import { shiftService } from '../../services/shifts/shiftService.js';
import { staffRepo } from '../../database/repositories/staffRepo.js';
import { buildShiftSummaryPayload } from '../../embeds/panels/staffPanels.js';
import { statusPayload } from '../../embeds/builders/v2Builder.js';
import { formatDuration } from '../../utils/formatters.js';

export default {
  name: 'shift',
  description: 'Manage and monitor WVRP staff shifts (online, active, start, end, leaderboard).',
  category: COMMAND_CATEGORIES.SHIFTS,
  usage: '/shift <online|active|start|end|leaderboard>',
  minLevel: PERMISSION_LEVELS.TRIAL_STAFF,
  cooldown: 3,
  slash: new SlashCommandBuilder()
    .setName('shift')
    .setDescription('WVRP staff shift tracking & ER:LC presence.')
    .addSubcommand((s) => s.setName('online').setDescription('View online ER:LC staff and active Discord shifts.'))
    .addSubcommand((s) => s.setName('active').setDescription('View currently active staff shifts.'))
    .addSubcommand((s) => s.setName('start').setDescription('Clock in for a staff shift.').addStringOption((o) => o.setName('department').setDescription('Department or assignment').setRequired(false)))
    .addSubcommand((s) => s.setName('end').setDescription('Clock out from your current staff shift.').addStringOption((o) => o.setName('notes').setDescription('Optional shift summary').setRequired(false)))
    .addSubcommand((s) => s.setName('leaderboard').setDescription('View top staff shift hours.')),
  async execute(ctx) {
    const sub = ctx.subcommand || 'online';

    if (sub === 'online' || sub === 'active') {
      await ctx.defer();
      const summary = await shiftService.getOnlineStaffSummary(ctx.guild.id);
      return ctx.reply(buildShiftSummaryPayload(summary));
    }

    if (sub === 'start') {
      const dept = (ctx.isSlash ? ctx.getString('department') : ctx.getRestText(1)) || 'General Staff';
      const res = await shiftService.startShift(ctx.guild.id, ctx.user.id, dept);
      return ctx.reply(statusPayload({
        type: res.ok ? 'success' : 'warning',
        title: res.ok ? 'Shift Started' : 'Shift Active',
        message: res.ok
          ? `Clocked in under **${dept}**${res.shift.erlc_verified ? ' (ER:LC in-game staff verified)' : ''}.`
          : res.error,
      }));
    }

    if (sub === 'end') {
      const notes = ctx.isSlash ? ctx.getString('notes') : ctx.getRestText(1);
      const res = shiftService.endShift(ctx.guild.id, ctx.user.id, notes);
      return ctx.reply(statusPayload({
        type: res.ok ? 'success' : 'warning',
        title: res.ok ? 'Shift Ended' : 'No Active Shift',
        message: res.ok ? `Clocked out. Logged duration: **${formatDuration(res.shift.duration_ms)}**.` : res.error,
      }));
    }

    if (sub === 'leaderboard') {
      const rows = staffRepo.getShiftLeaderboard(ctx.guild.id, 0, 10);
      const body = rows.length
        ? rows.map((r, i) => `**#${i + 1}** <@${r.user_id}> — **${formatDuration(r.total_duration_ms)}** (${r.shift_count} shifts)`).join('\n')
        : 'No completed shifts logged yet.';
      return ctx.reply(statusPayload({ type: 'info', title: 'All-Time Shift Leaderboard', message: body }));
    }

    return ctx.reply(statusPayload({ type: 'error', title: 'Invalid Subcommand', message: 'Use `/shift <online|active|start|end|leaderboard>`.', ephemeral: true }));
  },
};
