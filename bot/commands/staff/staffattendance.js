import { SlashCommandBuilder } from 'discord.js';
import { COMMAND_CATEGORIES, PERMISSION_LEVELS } from '../../../shared/constants/index.js';
import { staffRepo } from '../../database/repositories/staffRepo.js';
import { buildStaffAttendancePayload } from '../../embeds/panels/staffPanels.js';
import { statusPayload } from '../../embeds/builders/v2Builder.js';
import { hasPermissionLevel } from '../../utils/permissions.js';
import { auditService } from '../../services/logging/auditService.js';
import { getChannelsConfig } from '../../config/channels.js';

export default {
  name: 'staffattendance',
  aliases: ['sattendance'],
  description: 'View or log staff duty and meeting attendance records.',
  category: COMMAND_CATEGORIES.STAFF,
  usage: '/staffattendance <view|log>',
  minLevel: PERMISSION_LEVELS.STAFF,
  cooldown: 5,
  slash: new SlashCommandBuilder()
    .setName('staffattendance')
    .setDescription('View or log WVRP staff attendance records.')
    .addSubcommand((s) =>
      s.setName('view')
        .setDescription('View attendance logs for a staff member.')
        .addUserOption((o) => o.setName('user').setDescription('Target staff member').setRequired(false))
    )
    .addSubcommand((s) =>
      s.setName('log')
        .setDescription('Log an attendance status for a staff member (High Rank+).')
        .addUserOption((o) => o.setName('user').setDescription('Staff member').setRequired(true))
        .addStringOption((o) =>
          o.setName('status')
            .setDescription('Attendance status')
            .setRequired(true)
            .addChoices(
              { name: 'Present', value: 'present' },
              { name: 'Late', value: 'late' },
              { name: 'Excused', value: 'excused' },
              { name: 'Absent', value: 'absent' },
            )
        )
        .addStringOption((o) => o.setName('notes').setDescription('Optional meeting or session note').setRequired(false))
    ),
  async execute(ctx) {
    if (!ctx.guild) {
      return ctx.reply(statusPayload({ type: 'error', title: 'Guild Only', message: 'This command must be run inside a server.', ephemeral: true }));
    }
    const sub = ctx.subcommand || (ctx.args[0]?.toLowerCase() === 'log' ? 'log' : 'view');

    if (sub === 'log') {
      if (!hasPermissionLevel(ctx.member, PERMISSION_LEVELS.HIGH_RANK)) {
        return ctx.reply(statusPayload({ type: 'error', title: 'High Rank Required', message: 'Only High Rank+ can log attendance records.', ephemeral: true }));
      }
      const target = await ctx.getUser(1, 'user');
      const status = (ctx.isSlash ? ctx.getString('status') : ctx.args[2])?.toLowerCase();
      const notes = ctx.isSlash ? ctx.getString('notes') : ctx.getRestText(3);
      if (!target || !['present', 'late', 'excused', 'absent'].includes(status)) {
        return ctx.reply(statusPayload({ type: 'error', title: 'Invalid Arguments', message: 'Provide a user and status (`present`, `late`, `excused`, or `absent`).', ephemeral: true }));
      }

      staffRepo.recordAttendance({
        guildId: ctx.guild.id,
        userId: target.id,
        status,
        source: 'manual',
        notes: notes || null,
        recordedBy: ctx.user.id,
      });

      await auditService.log(ctx.client, {
        guildId: ctx.guild.id,
        actorId: ctx.user.id,
        action: 'staff_attendance_logged',
        targetId: target.id,
        details: { status, notes: notes || null },
        channelOverrideId: getChannelsConfig().staffLogs,
      });

      const logs = staffRepo.listAttendance(ctx.guild.id, target.id);
      return ctx.reply(buildStaffAttendancePayload(target.id, logs));
    }

    const target = (await ctx.getUser(sub === 'view' && !ctx.isSlash ? 1 : 0, 'user')) || ctx.user;
    const logs = staffRepo.listAttendance(ctx.guild.id, target.id);
    return ctx.reply(buildStaffAttendancePayload(target.id, logs));
  },
};
