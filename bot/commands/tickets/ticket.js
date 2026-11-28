import { SlashCommandBuilder } from 'discord.js';
import { COMMAND_CATEGORIES, PERMISSION_LEVELS, TICKET_PRIORITIES } from '../../../shared/constants/index.js';
import { ticketRepo } from '../../database/repositories/ticketRepo.js';
import { ticketService } from '../../services/tickets/ticketService.js';
import {
  buildTicketChannelPayload,
  buildCloseRequestPayload,
  buildTicketClosedSummaryPayload,
  buildTicketClaimedPayload,
  buildTicketUnclaimedPayload,
  buildTicketEscalatedPayload,
  buildTicketAssignedManagementPayload,
  buildTicketMemberChangePayload,
  buildTicketAiEnabledPayload,
  buildTicketAiDisabledPayload,
  buildTicketAiStatePayload,
  buildTicketRenamedPayload,
  buildTicketPriorityPayload,
  buildTicketInfoRequestedPayload,
  buildTicketMarkedPendingPayload,
  buildTicketReopenedPayload,
} from '../../embeds/panels/ticketPanels.js';
import { statusPayload } from '../../embeds/builders/v2Builder.js';
import { getChannelsConfig } from '../../config/channels.js';
import { sanitizeChannelSlug } from '../../utils/validators.js';
import { hasPermissionLevel } from '../../utils/permissions.js';
import { dmService } from '../../services/notifications/dmService.js';

export default {
  name: 'ticket',
  description: 'Manage an active WVRP ticket (claim, unclaim, add, remove, priority, escalate, assign-management, pending, request-info, reopen, rename, ai, close).',
  category: COMMAND_CATEGORIES.TICKETS,
  usage: '/ticket <subcommand>',
  minLevel: PERMISSION_LEVELS.TRIAL_STAFF,
  cooldown: 2,
  slash: new SlashCommandBuilder()
    .setName('ticket')
    .setDescription('Manage an active WVRP support ticket.')
    .addSubcommand((s) => s.setName('add').setDescription('Add a staff member or user to this ticket.').addUserOption((o) => o.setName('user').setDescription('Member to add').setRequired(true)))
    .addSubcommand((s) => s.setName('remove').setDescription('Remove a member from this ticket.').addUserOption((o) => o.setName('user').setDescription('Member to remove').setRequired(true)))
    .addSubcommand((s) => s.setName('claim').setDescription('Claim this ticket.'))
    .addSubcommand((s) => s.setName('unclaim').setDescription('Release claim on this ticket.'))
    .addSubcommand((s) => s.setName('close').setDescription('Close this ticket and archive its transcript.').addStringOption((o) => o.setName('reason').setDescription('Close reason').setRequired(false)))
    .addSubcommand((s) => s.setName('rename').setDescription('Rename the ticket channel.').addStringOption((o) => o.setName('name').setDescription('New channel name').setRequired(true)))
    .addSubcommand((s) => s.setName('close-request').setDescription('Request ticket closure confirmation from the opener.'))
    .addSubcommand((s) => s.setName('priority').setDescription('Increase, decrease, or set ticket priority.').addStringOption((o) => o.setName('level').setDescription('Priority action or level').setRequired(true).addChoices(
      { name: 'Increase Priority (+)', value: 'up' },
      { name: 'Decrease Priority (-)', value: 'down' },
      { name: 'Low', value: 'low' },
      { name: 'Normal', value: 'normal' },
      { name: 'High', value: 'high' },
      { name: 'Urgent', value: 'urgent' },
    )))
    .addSubcommand((s) => s.setName('escalate').setDescription('Escalate ticket to High Rank / Management.').addStringOption((o) => o.setName('reason').setDescription('Escalation reason').setRequired(false)))
    .addSubcommand((s) => s.setName('assign-management').setDescription('Assign this ticket to Management.').addUserOption((o) => o.setName('manager').setDescription('Specific Management member (optional)').setRequired(false)))
    .addSubcommand((s) => s.setName('request-info').setDescription('Request additional information from the ticket opener.').addStringOption((o) => o.setName('details').setDescription('What details are needed').setRequired(false)))
    .addSubcommand((s) => s.setName('pending').setDescription('Mark ticket as pending.').addStringOption((o) => o.setName('reason').setDescription('Pending note').setRequired(false)))
    .addSubcommand((s) => s.setName('reopen').setDescription('Reopen a pending or paused ticket back to open status.').addStringOption((o) => o.setName('reason').setDescription('Reopen reason').setRequired(false)))
    .addSubcommand((s) => s.setName('ai').setDescription('Enable, disable, pause, or resume AI assistant in this ticket.').addStringOption((o) => o.setName('state').setDescription('AI state action').setRequired(true).addChoices(
      { name: 'Enable AI', value: 'enable' },
      { name: 'Disable AI', value: 'disable' },
      { name: 'Pause AI', value: 'pause' },
      { name: 'Resume AI', value: 'resume' },
    ))),
  async execute(ctx) {
    const ticket = ticketRepo.getByChannelId(ctx.channel.id);
    if (!ticket) {
      return ctx.reply(statusPayload({ type: 'error', title: 'Not a Ticket Channel', message: 'This command must be run inside a ticket channel.', ephemeral: true }));
    }

    const sub = ctx.subcommand;

    if (!ticketService.canStaffHandleCategory(ctx.member, ticket.category)) {
      return ctx.reply(statusPayload({
        type: 'error',
        title: 'Restricted Ticket Category',
        message: 'Your current staff rank does not meet the minimum clearance required to manage this ticket category.',
        ephemeral: true,
      }));
    }

    if (sub === 'add') {
      const target = await ctx.getUser(1, 'user');
      if (!target) return ctx.reply(statusPayload({ type: 'error', title: 'Invalid User', message: 'Provide a valid user to add.', ephemeral: true }));
      const existingPart = ticketRepo.listParticipants(ticket.id).find((p) => p.user_id === target.id);
      if (existingPart) {
        return ctx.reply(statusPayload({ type: 'warning', title: 'Already in Ticket', message: `<@${target.id}> already has access to \`${ticket.ticket_code}\`.`, ephemeral: true }));
      }
      await ctx.channel.permissionOverwrites.edit(target.id, {
        ViewChannel: true,
        SendMessages: true,
        ReadMessageHistory: true,
        AttachFiles: true,
      });
      ticketRepo.addParticipant(ticket.id, target.id, 'staff', ctx.user.id);
      ticketRepo.logEvent({ ticketId: ticket.id, eventType: 'staff_added', actorId: ctx.user.id, targetId: target.id, summary: `Added ${target.id}` });
      const payload = buildTicketMemberChangePayload({ ticket, targetId: target.id, actorId: ctx.user.id, added: true });
      await ticketService.mirrorEventToTicketLogs(ctx.client, payload);
      return ctx.reply(payload);
    }

    if (sub === 'remove') {
      const target = await ctx.getUser(1, 'user');
      if (!target) return ctx.reply(statusPayload({ type: 'error', title: 'Invalid User', message: 'Provide a valid user to remove.', ephemeral: true }));
      if (target.id === ticket.opener_id) {
        return ctx.reply(statusPayload({ type: 'error', title: 'Not Allowed', message: 'Cannot remove the original ticket opener.', ephemeral: true }));
      }
      await ctx.channel.permissionOverwrites.delete(target.id).catch(() => null);
      ticketRepo.removeParticipant(ticket.id, target.id);
      ticketRepo.logEvent({ ticketId: ticket.id, eventType: 'staff_removed', actorId: ctx.user.id, targetId: target.id, summary: `Removed ${target.id}` });
      const payload = buildTicketMemberChangePayload({ ticket, targetId: target.id, actorId: ctx.user.id, added: false });
      await ticketService.mirrorEventToTicketLogs(ctx.client, payload);
      return ctx.reply(payload);
    }

    if (sub === 'claim') {
      if (ticket.claimed_by === ctx.user.id) {
        return ctx.reply(statusPayload({ type: 'warning', title: 'Already Claimed', message: 'You already own this ticket claim.', ephemeral: true }));
      }
      if (ticket.claimed_by && !ticketService.canOverrideOwnership(ctx.member)) {
        return ctx.reply(statusPayload({
          type: 'error',
          title: 'Ticket Already Claimed',
          message: `This ticket is already claimed by <@${ticket.claimed_by}>. Only High Rank / Management+ can override active ownership.`,
          ephemeral: true,
        }));
      }
      const updated = ticketRepo.updateClaim(ticket.id, ctx.user.id);
      ticketRepo.logEvent({ ticketId: ticket.id, eventType: 'claimed', actorId: ctx.user.id, summary: 'Ticket claimed' });
      const payload = buildTicketClaimedPayload(updated, ctx.user.id);
      await ticketService.mirrorEventToTicketLogs(ctx.client, payload);
      return ctx.reply(payload);
    }

    if (sub === 'unclaim') {
      if (!ticket.claimed_by) {
        return ctx.reply(statusPayload({ type: 'warning', title: 'Not Claimed', message: 'This ticket is not currently claimed.', ephemeral: true }));
      }
      if (ticket.claimed_by !== ctx.user.id && !ticketService.canOverrideOwnership(ctx.member)) {
        return ctx.reply(statusPayload({
          type: 'error',
          title: 'Ownership Protected',
          message: `Only <@${ticket.claimed_by}> or High Rank / Management+ can unclaim this ticket.`,
          ephemeral: true,
        }));
      }
      const updated = ticketRepo.updateClaim(ticket.id, null);
      ticketRepo.logEvent({ ticketId: ticket.id, eventType: 'unclaimed', actorId: ctx.user.id, summary: 'Ticket unclaimed' });
      const payload = buildTicketUnclaimedPayload(updated, ctx.user.id);
      await ticketService.mirrorEventToTicketLogs(ctx.client, payload);
      return ctx.reply(payload);
    }

    if (sub === 'rename') {
      const rawName = ctx.isSlash ? ctx.getString('name') : ctx.getRestText(1);
      if (!rawName) return ctx.reply(statusPayload({ type: 'error', title: 'Missing Name', message: 'Provide a new channel name.', ephemeral: true }));
      const slug = sanitizeChannelSlug(rawName);
      try {
        await ctx.channel.setName(slug);
      } catch (err) {
        return ctx.reply(statusPayload({
          type: 'error',
          title: 'Channel Rename Failed',
          message: `Discord prevented renaming this channel (${err?.message || 'rate limit or missing permission'}).`,
          ephemeral: true,
        }));
      }
      ticketRepo.logEvent({ ticketId: ticket.id, eventType: 'renamed', actorId: ctx.user.id, summary: `Renamed to #${slug}` });
      const payload = buildTicketRenamedPayload(ticket, ctx.user.id, slug);
      await ticketService.mirrorEventToTicketLogs(ctx.client, payload);
      return ctx.reply(payload);
    }

    if (sub === 'close-request') {
      ticketRepo.logEvent({ ticketId: ticket.id, eventType: 'close_requested', actorId: ctx.user.id, summary: 'Requested closure confirmation' });
      const payload = buildCloseRequestPayload(ticket, ctx.user.id);
      await ticketService.mirrorEventToTicketLogs(ctx.client, payload);
      return ctx.reply(payload);
    }

    if (sub === 'priority') {
      const arg = (ctx.isSlash ? ctx.getString('level') : ctx.args[1])?.toLowerCase();
      let nextPriority = arg;
      if (arg === 'up' || arg === 'down') {
        const stepped = ticketService.stepPriority(ticket.priority, arg);
        if (!stepped.changed) {
          return ctx.reply(statusPayload({ type: 'warning', title: 'Priority Boundary Reached', message: `Ticket is already at **${ticket.priority.toUpperCase()}** priority.`, ephemeral: true }));
        }
        nextPriority = stepped.next;
      }
      if (!Object.values(TICKET_PRIORITIES).includes(nextPriority)) {
        return ctx.reply(statusPayload({ type: 'error', title: 'Invalid Priority', message: 'Valid priorities: up, down, low, normal, high, urgent.', ephemeral: true }));
      }
      if (ticket.priority === nextPriority) {
        return ctx.reply(statusPayload({ type: 'warning', title: 'Unchanged Priority', message: `Ticket priority is already **${nextPriority.toUpperCase()}**.`, ephemeral: true }));
      }
      const prev = ticket.priority;
      const updated = ticketRepo.updatePriority(ticket.id, nextPriority);
      ticketRepo.logEvent({ ticketId: ticket.id, eventType: 'priority_changed', actorId: ctx.user.id, summary: `${prev} -> ${nextPriority}` });
      const payload = buildTicketPriorityPayload(updated, ctx.user.id, nextPriority, prev);
      await ticketService.mirrorEventToTicketLogs(ctx.client, payload);
      return ctx.reply(payload);
    }

    if (sub === 'escalate') {
      if (ticket.escalated) {
        return ctx.reply(statusPayload({ type: 'warning', title: 'Already Escalated', message: 'This ticket is already escalated to High Rank / Management.', ephemeral: true }));
      }
      const reason = (ctx.isSlash ? ctx.getString('reason') : ctx.getRestText(1)) || 'Escalated via staff command';
      const updated = ticketRepo.setEscalated(ticket.id, true);
      ticketRepo.setAiPaused(ticket.id, true);
      ticketRepo.logEvent({ ticketId: ticket.id, eventType: 'escalated', actorId: ctx.user.id, summary: reason });
      const opener = await ctx.client.users.fetch(updated.opener_id).catch(() => null);
      await ctx.channel.send(buildTicketChannelPayload(ticketRepo.getById(ticket.id), opener)).catch(() => null);
      const payload = buildTicketEscalatedPayload(updated, ctx.user.id, reason);
      await ticketService.mirrorEventToTicketLogs(ctx.client, payload);
      return ctx.reply(payload);
    }

    if (sub === 'assign-management') {
      const manager = await ctx.getUser(1, 'manager');
      if (manager) {
        const memberObj = await ctx.guild.members.fetch(manager.id).catch(() => null);
        if (memberObj && !hasPermissionLevel(memberObj, PERMISSION_LEVELS.MANAGEMENT)) {
          return ctx.reply(statusPayload({ type: 'error', title: 'Invalid Assignee', message: 'Target user must hold **Management+** permissions.', ephemeral: true }));
        }
        await ctx.channel.permissionOverwrites.edit(manager.id, { ViewChannel: true, SendMessages: true, ReadMessageHistory: true }).catch(() => null);
      }
      const updated = ticketRepo.assignManagement(ticket.id, manager?.id || null);
      ticketRepo.setAiPaused(ticket.id, true);
      ticketRepo.logEvent({ ticketId: ticket.id, eventType: 'assigned_management', actorId: ctx.user.id, targetId: manager?.id || null, summary: 'Assigned to Management' });
      const payload = buildTicketAssignedManagementPayload(updated, ctx.user.id, manager?.id || null);
      await ticketService.mirrorEventToTicketLogs(ctx.client, payload);
      return ctx.reply(payload);
    }

    if (sub === 'request-info') {
      const details = ctx.isSlash ? ctx.getString('details') : ctx.getRestText(1);
      const updated = ticketRepo.setPendingStatus(ticket.id, { pending: true, infoRequested: true });
      ticketRepo.logEvent({ ticketId: ticket.id, eventType: 'info_requested', actorId: ctx.user.id, summary: details || 'Requested info' });
      const payload = buildTicketInfoRequestedPayload(updated, ctx.user.id, details);
      await ticketService.mirrorEventToTicketLogs(ctx.client, payload);
      return ctx.reply(payload);
    }

    if (sub === 'pending') {
      if (ticket.status === 'pending' && !ticket.pending_info) {
        return ctx.reply(statusPayload({ type: 'warning', title: 'Already Pending', message: 'This ticket is already marked **PENDING**.', ephemeral: true }));
      }
      const reason = ctx.isSlash ? ctx.getString('reason') : ctx.getRestText(1);
      const updated = ticketRepo.setPendingStatus(ticket.id, { pending: true, infoRequested: false });
      ticketRepo.logEvent({ ticketId: ticket.id, eventType: 'marked_pending', actorId: ctx.user.id, summary: reason || 'Marked pending' });
      const payload = buildTicketMarkedPendingPayload(updated, ctx.user.id, reason);
      await ticketService.mirrorEventToTicketLogs(ctx.client, payload);
      return ctx.reply(payload);
    }

    if (sub === 'reopen') {
      if (ticket.status === 'open') {
        return ctx.reply(statusPayload({ type: 'warning', title: 'Already Open', message: 'This ticket is already in **OPEN** status.', ephemeral: true }));
      }
      const reason = ctx.isSlash ? ctx.getString('reason') : ctx.getRestText(1);
      const updated = ticketRepo.reopenTicket(ticket.id, ctx.user.id);
      ticketRepo.logEvent({ ticketId: ticket.id, eventType: 'reopened', actorId: ctx.user.id, summary: reason || 'Ticket reopened' });
      const payload = buildTicketReopenedPayload(updated, ctx.user.id, reason);
      await ticketService.mirrorEventToTicketLogs(ctx.client, payload);
      return ctx.reply(payload);
    }

    if (sub === 'ai') {
      const state = (ctx.isSlash ? ctx.getString('state') : ctx.args[1])?.toLowerCase();
      if (!['enable', 'disable', 'pause', 'resume'].includes(state)) {
        return ctx.reply(statusPayload({ type: 'error', title: 'Invalid State', message: 'Specify `enable`, `disable`, `pause`, or `resume`.', ephemeral: true }));
      }
      const paused = state === 'pause' || state === 'disable';
      const updated = ticketRepo.setAiPaused(ticket.id, paused);
      ticketRepo.logEvent({ ticketId: ticket.id, eventType: `ai_${state}`, actorId: ctx.user.id, summary: `AI ${state}` });

      let payload;
      if (state === 'enable') payload = buildTicketAiEnabledPayload(updated, ctx.user.id);
      else if (state === 'disable') payload = buildTicketAiDisabledPayload(updated, ctx.user.id);
      else payload = buildTicketAiStatePayload(updated, ctx.user.id, paused);

      await ticketService.mirrorEventToTicketLogs(ctx.client, payload);
      return ctx.reply(payload);
    }

    if (sub === 'close') {
      await ctx.defer();
      const reason = (ctx.isSlash ? ctx.getString('reason') : ctx.getRestText(1)) || 'Closed by staff';
      const closed = await ticketService.closeTicket({
        guild: ctx.guild,
        channel: ctx.channel,
        ticket,
        closedByUser: ctx.user,
        reason,
      });
      if (!closed.ok) return ctx.reply(statusPayload({ type: 'error', title: 'Close Aborted', message: closed.error }));

      const summaryPayload = buildTicketClosedSummaryPayload({
        ticket: closed.ticket,
        closedById: ctx.user.id,
        handledById: closed.ticket.claimed_by || ctx.user.id,
        openedAt: closed.ticket.created_at,
        closedAt: closed.ticket.closed_at,
        durationMs: closed.durationMs,
        messagesCount: closed.messagesCount,
        transcriptUrl: closed.transcriptUrl,
      });

      const logChannelId = getChannelsConfig().ticketLogs;
      if (logChannelId) {
        const logCh = await ctx.client.channels.fetch(logChannelId).catch(() => null);
        if (logCh?.isTextBased()) {
          const files = closed.attachment ? [closed.attachment] : [];
          await logCh.send({ ...summaryPayload, files }).catch(() => null);
        }
      }

      const dmRes = await dmService.sendTrackedDm({
        client: ctx.client,
        guildId: ctx.guild.id,
        userId: ticket.opener_id,
        actorId: ctx.user.id,
        eventType: 'ticket_closed',
        referenceCode: ticket.ticket_code,
        dedupeKey: `ticket_closed:${ticket.ticket_code}`,
        payload: summaryPayload,
        files: closed.attachment ? [closed.attachment] : [],
        failLogChannelId: logChannelId,
      });

      await ctx.reply(statusPayload({
        type: 'success',
        title: 'Ticket Closing',
        message: [
          `Transcript archived (${closed.messagesCount} messages). Deleting channel in 5 seconds.`,
          closed.transcriptUrl ? `• **Transcript Link:** ${closed.transcriptUrl}` : '• **Transcript:** Attached HTML archive (CookieAPI offline/unconfigured)',
          dmRes.delivered ? '• **Opener DM:** Delivered' : `• **Opener DM:** Failed (${dmRes.error})`,
        ].join('\n'),
      }));
      if (closed.safeToDeleteChannel) {
        setTimeout(() => ctx.channel.delete(`Ticket ${ticket.ticket_code} closed`).catch(() => null), 5000);
      }
      return;
    }

    return ctx.reply(statusPayload({ type: 'error', title: 'Unknown Subcommand', message: 'Use `/ticket <add|remove|claim|unclaim|close|rename|close-request|priority|escalate|assign-management|request-info|pending|reopen|ai>`.', ephemeral: true }));
  },
};
