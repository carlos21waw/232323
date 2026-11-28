import { SlashCommandBuilder } from 'discord.js';
import { COMMAND_CATEGORIES, PERMISSION_LEVELS } from '../../../shared/constants/index.js';
import { staffRepo } from '../../database/repositories/staffRepo.js';
import { buildStaffNotesPayload } from '../../embeds/panels/staffPanels.js';
import { statusPayload } from '../../embeds/builders/v2Builder.js';
import { auditService } from '../../services/logging/auditService.js';
import { getChannelsConfig } from '../../config/channels.js';

export default {
  name: 'staffnotes',
  aliases: ['snotes'],
  description: 'Manage confidential Management-only notes on WVRP staff members.',
  category: COMMAND_CATEGORIES.STAFF,
  usage: '/staffnotes <add|view|delete>',
  minLevel: PERMISSION_LEVELS.MANAGEMENT,
  cooldown: 3,
  slash: new SlashCommandBuilder()
    .setName('staffnotes')
    .setDescription('Confidential Management-only staff notes.')
    .addSubcommand((s) =>
      s.setName('add')
        .setDescription('Add a confidential Management note to a staff member.')
        .addUserOption((o) => o.setName('user').setDescription('Target staff member').setRequired(true))
        .addStringOption((o) => o.setName('note').setDescription('Confidential note').setRequired(true))
    )
    .addSubcommand((s) =>
      s.setName('view')
        .setDescription('View confidential Management notes for a staff member.')
        .addUserOption((o) => o.setName('user').setDescription('Target staff member').setRequired(true))
    )
    .addSubcommand((s) =>
      s.setName('delete')
        .setDescription('Delete a confidential Management note by ID.')
        .addIntegerOption((o) => o.setName('note_id').setDescription('Note numeric ID').setRequired(true))
    ),
  async execute(ctx) {
    if (!ctx.guild) {
      return ctx.reply(statusPayload({ type: 'error', title: 'Guild Only', message: 'This command must be run inside a server.', ephemeral: true }));
    }
    const sub = ctx.subcommand || (ctx.args[0]?.toLowerCase() || 'view');

    if (sub === 'add') {
      const target = await ctx.getUser(1, 'user');
      const note = ctx.isSlash ? ctx.getString('note') : ctx.getRestText(2);
      if (!target || !note) {
        return ctx.reply(statusPayload({ type: 'error', title: 'Invalid Arguments', message: 'Provide a staff member and note text.', ephemeral: true }));
      }
      staffRepo.addStaffNote({
        guildId: ctx.guild.id,
        targetUserId: target.id,
        authorId: ctx.user.id,
        note,
      });
      await auditService.log(ctx.client, {
        guildId: ctx.guild.id,
        actorId: ctx.user.id,
        action: 'staff_note_added',
        targetId: target.id,
        details: { length: note.length },
        channelOverrideId: getChannelsConfig().auditLogs,
      });
      const notes = staffRepo.listStaffNotes(ctx.guild.id, target.id);
      return ctx.reply(buildStaffNotesPayload(target.id, notes));
    }

    if (sub === 'delete') {
      const noteId = ctx.isSlash ? ctx.getInteger('note_id') : Number.parseInt(ctx.args[1], 10);
      if (!Number.isFinite(noteId)) {
        return ctx.reply(statusPayload({ type: 'error', title: 'Invalid ID', message: 'Provide a valid numeric note ID.', ephemeral: true }));
      }
      const deleted = staffRepo.deleteStaffNote(ctx.guild.id, noteId);
      if (!deleted) {
        return ctx.reply(statusPayload({ type: 'error', title: 'Not Found', message: `Staff note #${noteId} was not found.`, ephemeral: true }));
      }
      await auditService.log(ctx.client, {
        guildId: ctx.guild.id,
        actorId: ctx.user.id,
        action: 'staff_note_deleted',
        targetId: String(noteId),
        details: { noteId },
        channelOverrideId: getChannelsConfig().auditLogs,
      });
      return ctx.reply(statusPayload({ type: 'success', title: 'Note Deleted', message: `Confidential note \`#${noteId}\` removed.`, ephemeral: true }));
    }

    const target = await ctx.getUser(1, 'user');
    if (!target) {
      return ctx.reply(statusPayload({ type: 'error', title: 'User Required', message: 'Specify a staff member to inspect.', ephemeral: true }));
    }
    const notes = staffRepo.listStaffNotes(ctx.guild.id, target.id);
    return ctx.reply(buildStaffNotesPayload(target.id, notes));
  },
};
