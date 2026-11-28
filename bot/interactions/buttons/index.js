import { ModalBuilder, TextInputBuilder, TextInputStyle, ActionRowBuilder } from 'discord.js';
import { ticketRepo } from '../../database/repositories/ticketRepo.js';
import { ticketService } from '../../services/tickets/ticketService.js';
import { applicationRepo } from '../../database/repositories/applicationRepo.js';
import { applicationService } from '../../services/applications/applicationService.js';
import { watchdogRepo } from '../../database/repositories/watchdogRepo.js';
import { watchdogService } from '../../services/watchdog/watchdogService.js';
import { sessionService } from '../../services/sessions/sessionService.js';
import { shiftService } from '../../services/shifts/shiftService.js';
import { erlcServerService } from '../../services/erlc/serverService.js';
import { erlcPlayerService } from '../../services/erlc/playerService.js';
import { verificationService } from '../../services/roblox/verificationService.js';
import { communityRepo } from '../../database/repositories/communityRepo.js';
import { engagementRepo } from '../../database/repositories/engagementRepo.js';
import { economyRepo } from '../../database/repositories/economyRepo.js';
import { staffRepo } from '../../database/repositories/staffRepo.js';
import { checkAccess } from '../../middleware/permissions.js';
import { isStaffMember, isReviewer } from '../../utils/permissions.js';
import { PERMISSION_LEVELS, APPLICATION_DECISIONS, WATCHDOG_STATUSES } from '../../../shared/constants/index.js';
import { statusPayload } from '../../embeds/builders/v2Builder.js';
import {
  buildTicketChannelPayload,
  buildCloseRequestPayload,
  buildTicketCategorySelectPayload,
  buildTicketClosedSummaryPayload,
  buildTicketGreetingPayload,
  buildTicketClaimedPayload,
  buildTicketUnclaimedPayload,
  buildTicketEscalatedPayload,
  buildTicketAssignedManagementPayload,
  buildTicketAiStatePayload,
  buildTicketPriorityPayload,
  buildTicketInfoRequestedPayload,
  buildTicketMarkedPendingPayload,
  buildTicketReopenedPayload,
} from '../../embeds/panels/ticketPanels.js';
import { buildApplicationReviewPayload, buildSubmissionDetailsPayload, buildApplicationHistoryPayload } from '../../embeds/panels/applicationPanels.js';
import { buildSessionAnnouncementPayload } from '../../embeds/panels/sessionPanels.js';
import { buildShiftSummaryPayload, buildLoaAcceptedPayload, buildLoaDeniedPayload } from '../../embeds/panels/staffPanels.js';
import { buildErlcServerInfoPayload, buildErlcPlayersPayload } from '../../embeds/panels/erlcPanels.js';
import { buildWatchdogAlertPayload } from '../../embeds/panels/watchdogPanels.js';
import { buildCommandDirectoryPayload } from '../../embeds/panels/commandDirectoryPanel.js';
import { buildGiveawayPayload, buildPollPayload, buildSuggestionPayload } from '../../embeds/panels/communityPanels.js';
import { dmService } from '../../services/notifications/dmService.js';
import { ticketAiService } from '../../services/groq/ticketAI.js';
import { getChannelsConfig } from '../../config/channels.js';
import { getRolesConfig } from '../../config/roles.js';
import { getConfig } from '../../config/index.js';

const DEPARTMENT_DETAILS = {
  wvsp: {
    name: 'West Virginia State Police (WVSP)',
    desc: 'Statewide highway patrol, felony traffic enforcement, criminal investigations, and rural county policing across West Virginia.',
    howToJoin: 'Open a **Department Coordination** ticket or check announcements for WVSP Academy recruitment cycles.',
  },
  kcso: {
    name: "Kanawha County Sheriff's Office (KCSO)",
    desc: 'County patrol operations, court security, civil process, warrant execution, and tactical response.',
    howToJoin: 'Open a **Department Coordination** ticket or watch recruitment notices for KCSO Cadet Intake.',
  },
  wvng: {
    name: 'West Virginia National Guard (WVNG)',
    desc: 'Disaster relief, state emergencies, search & rescue, and high-risk security support authorized by State Leadership.',
    howToJoin: 'Apply during announced WVNG selection boards or inquire via **Department Coordination**.',
  },
  doj: {
    name: 'Department of Justice (DOJ)',
    desc: 'State prosecution, judicial proceedings, legal oversight, and Internal Affairs coordination.',
    howToJoin: 'Submit an inquiry in **Management Tickets** or **Department Coordination** for Bar & Judicial openings.',
  },
  gov: {
    name: 'West Virginia State Government',
    desc: 'Executive administration, legislative affairs, municipal planning, and statewide civic roleplay.',
    howToJoin: 'Watch community announcements for civic appointments and elections.',
  },
  cfd: {
    name: 'Charleston Fire Department (CFD)',
    desc: 'Fire suppression, EMS life-support, hazmat containment, and technical rescue operations.',
    howToJoin: 'Open a **Department Coordination** ticket to request CFD/EMS Academy onboarding.',
  },
  wvdot: {
    name: 'WVDOT & Statewide Dispatch',
    desc: 'Highway maintenance, roadside recovery, traffic incident management, and 911/CAD emergency dispatch.',
    howToJoin: 'Open a **Department Coordination** ticket to apply for WVDOT or Statewide Communications.',
  },
};

export async function routeButtonInteraction(client, interaction) {
  const parts = interaction.customId.split(':');
  const [namespace, action, arg1, arg2] = parts;

  // -------------------------------------------------------------------------
  // TICKETS
  // -------------------------------------------------------------------------
  if (namespace === 'ticket') {
    if (action === 'get_support') {
      return interaction.reply(buildTicketCategorySelectPayload());
    }

    const ticketId = Number.parseInt(arg1, 10);
    const ticket = ticketRepo.getById(ticketId);
    if (!ticket) {
      return interaction.reply(statusPayload({ type: 'error', title: 'Ticket Not Found', message: 'This ticket record could not be located.', ephemeral: true }));
    }

    const staffOnlyActions = new Set([
      'claim', 'escalate', 'toggle_ai', 'close_request',
      'priority_up', 'priority_down', 'request_info', 'mark_pending', 'assign_mgmt',
    ]);
    if (staffOnlyActions.has(action)) {
      if (!isStaffMember(interaction.member)) {
        return interaction.reply(statusPayload({ type: 'error', title: 'Staff Only', message: 'Only authorized WVRP staff can perform this ticket control.', ephemeral: true }));
      }
      if (!ticketService.canStaffHandleCategory(interaction.member, ticket.category)) {
        return interaction.reply(statusPayload({
          type: 'error',
          title: 'Restricted Ticket Category',
          message: 'Your staff clearance does not match the required level for this ticket category.',
          ephemeral: true,
        }));
      }
    }

    if (action === 'claim') {
      if (ticket.claimed_by && ticket.claimed_by !== interaction.user.id && !ticketService.canOverrideOwnership(interaction.member)) {
        return interaction.reply(statusPayload({
          type: 'error',
          title: 'Ticket Already Claimed',
          message: `This ticket is claimed by <@${ticket.claimed_by}>. Only High Rank / Management+ can override ownership.`,
          ephemeral: true,
        }));
      }
      const nextClaimer = ticket.claimed_by === interaction.user.id ? null : interaction.user.id;
      const updated = ticketRepo.updateClaim(ticket.id, nextClaimer);
      ticketRepo.logEvent({
        ticketId: ticket.id,
        eventType: nextClaimer ? 'claimed' : 'unclaimed',
        actorId: interaction.user.id,
        summary: nextClaimer ? 'Ticket claimed via panel' : 'Ticket unclaimed via panel',
      });
      const opener = await client.users.fetch(updated.opener_id).catch(() => null);
      await interaction.update(buildTicketChannelPayload(updated, opener));
      const notice = nextClaimer
        ? buildTicketClaimedPayload(updated, interaction.user.id)
        : buildTicketUnclaimedPayload(updated, interaction.user.id);
      await interaction.followUp(notice).catch(() => null);
      await ticketService.mirrorEventToTicketLogs(client, notice);
      return;
    }

    if (action === 'escalate') {
      if (ticket.escalated) {
        return interaction.reply(statusPayload({ type: 'warning', title: 'Already Escalated', message: 'This ticket is already escalated.', ephemeral: true }));
      }
      const updated = ticketRepo.setEscalated(ticket.id, true);
      ticketRepo.setAiPaused(ticket.id, true);
      ticketRepo.logEvent({ ticketId: ticket.id, eventType: 'escalated', actorId: interaction.user.id, summary: 'Escalated via ticket panel' });
      const refreshed = ticketRepo.getById(ticket.id);
      const opener = await client.users.fetch(refreshed.opener_id).catch(() => null);
      await interaction.update(buildTicketChannelPayload(refreshed, opener));
      const notice = buildTicketEscalatedPayload(refreshed, interaction.user.id, 'Escalated by staff ticket control');
      await interaction.followUp(notice).catch(() => null);
      await ticketService.mirrorEventToTicketLogs(client, notice);
      return;
    }

    if (action === 'toggle_ai') {
      const updated = ticketRepo.setAiPaused(ticket.id, !ticket.ai_paused);
      ticketRepo.logEvent({
        ticketId: ticket.id,
        eventType: updated.ai_paused ? 'ai_paused' : 'ai_resumed',
        actorId: interaction.user.id,
        summary: updated.ai_paused ? 'AI paused' : 'AI resumed',
      });
      const opener = await client.users.fetch(updated.opener_id).catch(() => null);
      await interaction.update(buildTicketChannelPayload(updated, opener));
      const notice = buildTicketAiStatePayload(updated, interaction.user.id, Boolean(updated.ai_paused));
      await interaction.followUp(notice).catch(() => null);
      await ticketService.mirrorEventToTicketLogs(client, notice);
      return;
    }

    if (action === 'priority_up' || action === 'priority_down') {
      const direction = action === 'priority_up' ? 'up' : 'down';
      const step = ticketService.stepPriority(ticket.priority, direction);
      if (!step.changed) {
        return interaction.reply(statusPayload({ type: 'warning', title: 'Priority Limit', message: `Ticket is already at **${ticket.priority.toUpperCase()}**.`, ephemeral: true }));
      }
      const updated = ticketRepo.updatePriority(ticket.id, step.next);
      ticketRepo.logEvent({ ticketId: ticket.id, eventType: 'priority_changed', actorId: interaction.user.id, summary: `${step.previous} -> ${step.next}` });
      const opener = await client.users.fetch(updated.opener_id).catch(() => null);
      await interaction.update(buildTicketChannelPayload(updated, opener));
      const notice = buildTicketPriorityPayload(updated, interaction.user.id, step.next, step.previous);
      await interaction.followUp(notice).catch(() => null);
      await ticketService.mirrorEventToTicketLogs(client, notice);
      return;
    }

    if (action === 'request_info') {
      const updated = ticketRepo.setPendingStatus(ticket.id, { pending: true, infoRequested: true });
      ticketRepo.logEvent({ ticketId: ticket.id, eventType: 'info_requested', actorId: interaction.user.id, summary: 'Requested additional info' });
      const opener = await client.users.fetch(updated.opener_id).catch(() => null);
      await interaction.update(buildTicketChannelPayload(updated, opener));
      const notice = buildTicketInfoRequestedPayload(updated, interaction.user.id);
      await interaction.followUp(notice).catch(() => null);
      await ticketService.mirrorEventToTicketLogs(client, notice);
      return;
    }

    if (action === 'mark_pending') {
      const wasPending = ticket.status === 'pending';
      const updated = wasPending
        ? ticketRepo.reopenTicket(ticket.id, interaction.user.id)
        : ticketRepo.setPendingStatus(ticket.id, { pending: true, infoRequested: false });
      ticketRepo.logEvent({
        ticketId: ticket.id,
        eventType: wasPending ? 'reopened' : 'marked_pending',
        actorId: interaction.user.id,
        summary: wasPending ? 'Reopened active' : 'Marked pending',
      });
      const opener = await client.users.fetch(updated.opener_id).catch(() => null);
      await interaction.update(buildTicketChannelPayload(updated, opener));
      const notice = wasPending
        ? buildTicketReopenedPayload(updated, interaction.user.id)
        : buildTicketMarkedPendingPayload(updated, interaction.user.id);
      await interaction.followUp(notice).catch(() => null);
      await ticketService.mirrorEventToTicketLogs(client, notice);
      return;
    }

    if (action === 'assign_mgmt') {
      if (ticket.assigned_management_id) {
        return interaction.reply(statusPayload({ type: 'warning', title: 'Already Assigned', message: `Ticket is already assigned to <@${ticket.assigned_management_id}>.`, ephemeral: true }));
      }
      const updated = ticketRepo.assignManagement(ticket.id, interaction.user.id);
      ticketRepo.setAiPaused(ticket.id, true);
      ticketRepo.logEvent({ ticketId: ticket.id, eventType: 'assigned_management', actorId: interaction.user.id, targetId: interaction.user.id, summary: 'Assigned to Management queue' });
      const opener = await client.users.fetch(updated.opener_id).catch(() => null);
      await interaction.update(buildTicketChannelPayload(ticketRepo.getById(ticket.id), opener));
      const notice = buildTicketAssignedManagementPayload(updated, interaction.user.id, null);
      await interaction.followUp(notice).catch(() => null);
      await ticketService.mirrorEventToTicketLogs(client, notice);
      return;
    }

    if (action === 'close_request') {
      ticketRepo.logEvent({ ticketId: ticket.id, eventType: 'close_requested', actorId: interaction.user.id, summary: 'Closure requested' });
      const notice = buildCloseRequestPayload(ticket, interaction.user.id);
      await ticketService.mirrorEventToTicketLogs(client, notice);
      return interaction.reply(notice);
    }

    if (action === 'cancel_close' || action === 'keep_open') {
      ticketRepo.touchActivity(interaction.channelId);
      if (ticket.status === 'pending') ticketRepo.reopenTicket(ticket.id, interaction.user.id);
      ticketRepo.logEvent({ ticketId: ticket.id, eventType: 'reopened', actorId: interaction.user.id, summary: 'Confirmed keep open' });
      return interaction.reply(statusPayload({
        type: 'success',
        title: 'Ticket Kept Open',
        message: `<@${interaction.user.id}> confirmed this ticket remains active.`,
      }));
    }

    if (action === 'close' || action === 'confirm_close') {
      const canClose = isStaffMember(interaction.member) || interaction.user.id === ticket.opener_id;
      if (!canClose) {
        return interaction.reply(statusPayload({ type: 'error', title: 'Access Denied', message: 'Only staff or the ticket opener can close this ticket.', ephemeral: true }));
      }

      await interaction.deferReply();
      const closed = await ticketService.closeTicket({
        guild: interaction.guild,
        channel: interaction.channel,
        ticket,
        closedByUser: interaction.user,
        reason: action === 'confirm_close' ? 'Confirmed closure' : 'Closed via ticket controls',
      });
      if (!closed.ok) {
        return interaction.editReply(statusPayload({ type: 'error', title: 'Close Aborted', message: closed.error }));
      }

      const summaryPayload = buildTicketClosedSummaryPayload({
        ticket: closed.ticket,
        closedById: interaction.user.id,
        handledById: closed.ticket.claimed_by || interaction.user.id,
        openedAt: closed.ticket.created_at,
        closedAt: closed.ticket.closed_at,
        durationMs: closed.durationMs,
        messagesCount: closed.messagesCount,
        transcriptUrl: closed.transcriptUrl,
      });

      const logChannelId = getChannelsConfig().ticketLogs;
      if (logChannelId) {
        const logCh = await client.channels.fetch(logChannelId).catch(() => null);
        if (logCh?.isTextBased()) {
          const files = closed.attachment ? [closed.attachment] : [];
          await logCh.send({ ...summaryPayload, files }).catch(() => null);
        }
      }

      const dmRes = await dmService.sendTrackedDm({
        client,
        guildId: interaction.guildId,
        userId: ticket.opener_id,
        actorId: interaction.user.id,
        eventType: 'ticket_closed',
        referenceCode: ticket.ticket_code,
        dedupeKey: `ticket_closed:${ticket.ticket_code}`,
        payload: summaryPayload,
        files: closed.attachment ? [closed.attachment] : [],
        failLogChannelId: logChannelId,
      });

      await interaction.editReply(statusPayload({
        type: 'success',
        title: 'Ticket Closing',
        message: [
          `Transcript archived (${closed.messagesCount} messages). This channel will be deleted in 5 seconds.`,
          closed.transcriptUrl ? `• **Transcript Link:** ${closed.transcriptUrl}` : '• **Transcript:** Attached HTML archive',
          dmRes.delivered ? '• **Opener DM:** Delivered' : `• **Opener DM:** Failed (${dmRes.error})`,
        ].join('\n'),
      }));
      if (closed.safeToDeleteChannel) {
        setTimeout(() => {
          interaction.channel?.delete(`Ticket ${ticket.ticket_code} closed by ${interaction.user.tag}`).catch(() => null);
        }, 5000);
      }
      return;
    }
  }

  // -------------------------------------------------------------------------
  // APPLICATIONS
  // -------------------------------------------------------------------------
  if (namespace === 'app') {
    if (action === 'open_modal') {
      const appType = ['staff', 'media', 'cet'].includes(arg1) ? arg1 : 'staff';
      const elig = applicationService.checkEligibility({
        guildId: interaction.guildId,
        discordUser: interaction.user,
        appType,
      });
      if (!elig.ok) {
        return interaction.reply(statusPayload({ type: 'error', title: 'Application Ineligible', message: elig.error, ephemeral: true }));
      }
      const titleMap = {
        staff: 'WVRP Staff Application',
        media: 'WVRP Media Application',
        cet: 'WVRP CET Application',
      };
      const questions = applicationRepo.getQuestions(interaction.guildId).slice(0, 5);
      const modal = new ModalBuilder()
        .setCustomId(`app:submit_modal:${appType}`)
        .setTitle(titleMap[appType]);

      for (const q of questions) {
        const input = new TextInputBuilder()
          .setCustomId(`q_${q.id}`)
          .setLabel(q.prompt.slice(0, 45))
          .setStyle(q.max_length > 400 ? TextInputStyle.Paragraph : TextInputStyle.Short)
          .setRequired(Boolean(q.required))
          .setMaxLength(Math.min(4000, q.max_length || 1000));
        modal.addComponents(new ActionRowBuilder().addComponents(input));
      }

      return interaction.showModal(modal);
    }

    if (!isReviewer(interaction.member)) {
      return interaction.reply(statusPayload({
        type: 'error',
        title: 'Reviewer Access Required',
        message: 'Only authorized Application Reviewers may access or act on staff applications.',
        ephemeral: true,
      }));
    }

    const appId = Number.parseInt(arg1, 10);
    const app = applicationRepo.getFullById(appId);
    if (!app) {
      return interaction.reply(statusPayload({ type: 'error', title: 'Not Found', message: 'Application record not found.', ephemeral: true }));
    }

    if (action === 'view_submission') {
      applicationRepo.logReviewerAction(app.id, interaction.user.id, 'view_submission');
      return interaction.reply(buildSubmissionDetailsPayload(app));
    }

    if (action === 'history') {
      applicationRepo.logReviewerAction(app.id, interaction.user.id, 'view_history');
      const history = applicationRepo.getHistoryByApplicant(interaction.guildId, app.applicant_discord_id);
      return interaction.reply(buildApplicationHistoryPayload(app.applicant_discord_id, history));
    }

    if (action === 'assign_reviewer') {
      await interaction.deferUpdate();
      const res = await applicationService.assignReviewer({
        client,
        applicationId: app.id,
        actorUser: interaction.user,
        reviewerUserId: interaction.user.id,
      });
      if (!res.ok) {
        return interaction.followUp(statusPayload({ type: 'error', title: 'Assign Failed', message: res.error, ephemeral: true }));
      }
      await interaction.message.edit(buildApplicationReviewPayload(res.application)).catch(() => null);
      return interaction.followUp(statusPayload({
        type: 'success',
        title: 'Reviewer Assigned',
        message: `Application \`${app.application_code}\` assigned to <@${interaction.user.id}>.`,
        ephemeral: true,
      }));
    }

    if (action === 'request_info') {
      const modal = new ModalBuilder()
        .setCustomId(`app:info_modal:${app.id}`)
        .setTitle(`Request Info — ${app.application_code}`);
      const qInput = new TextInputBuilder()
        .setCustomId('clarification_prompt')
        .setLabel('Clarification Question (sent via DM)')
        .setStyle(TextInputStyle.Paragraph)
        .setRequired(true)
        .setMaxLength(1000);
      modal.addComponents(new ActionRowBuilder().addComponents(qInput));
      return interaction.showModal(modal);
    }

    if (action === 'open_ticket') {
      await interaction.deferReply({ flags: 64 });
      const applicant = await client.users.fetch(app.applicant_discord_id).catch(() => null);
      if (!applicant) {
        return interaction.editReply(statusPayload({ type: 'error', title: 'User Unavailable', message: 'Could not fetch applicant Discord user.' }));
      }
      const ticketRes = await ticketService.createTicket({
        guild: interaction.guild,
        opener: applicant,
        categoryKey: 'high_rank',
        subject: `Application Follow-Up (${app.application_code})`,
        linkedApplicationId: app.id,
        extraUserIds: [interaction.user.id],
      });
      if (!ticketRes.ok) {
        return interaction.editReply(statusPayload({ type: 'error', title: 'Ticket Failed', message: ticketRes.error }));
      }
      await ticketRes.channel.send(buildTicketChannelPayload(ticketRes.ticket, applicant));
      const greeting = await ticketAiService.generateInitialGreeting({
        guildId: interaction.guildId,
        ticket: ticketRes.ticket,
        openerTag: applicant.tag || applicant.username,
      });
      await ticketRes.channel.send(buildTicketGreetingPayload(ticketRes.ticket, applicant, greeting.text)).catch(() => null);
      applicationRepo.logReviewerAction(app.id, interaction.user.id, 'open_ticket', `Channel ${ticketRes.channel.id}`);
      return interaction.editReply(statusPayload({
        type: 'success',
        title: 'Review Ticket Created',
        message: `Opened private ticket <#${ticketRes.channel.id}> referencing application \`${app.application_code}\`.`,
      }));
    }

    if (action === 'accept' || action === 'deny') {
      await interaction.deferUpdate();
      const decision = action === 'accept' ? APPLICATION_DECISIONS.ACCEPTED : APPLICATION_DECISIONS.DENIED;
      const res = await applicationService.decideApplication({
        client,
        guild: interaction.guild,
        applicationId: app.id,
        reviewerUser: interaction.user,
        decision,
      });

      if (!res.ok) {
        return interaction.followUp(statusPayload({ type: 'error', title: 'Decision Conflict', message: res.error, ephemeral: true }));
      }

      await interaction.message.edit(buildApplicationReviewPayload(res.application)).catch(() => null);
      if (!res.dmDelivered) {
        await interaction.followUp(statusPayload({
          type: 'warning',
          title: 'Decision Recorded (DM Failed)',
          message: `Application \`${app.application_code}\` marked **${decision.toUpperCase()}**, but the applicant's DMs are disabled (${res.dmError}).`,
          ephemeral: true,
        }));
      }
      return;
    }

    if (action === 'accept_reason' || action === 'deny_reason') {
      const targetDecision = action === 'accept_reason' ? APPLICATION_DECISIONS.ACCEPTED : APPLICATION_DECISIONS.DENIED;
      const modal = new ModalBuilder()
        .setCustomId(`app:decision_modal:${targetDecision}:${app.id}`)
        .setTitle(targetDecision === APPLICATION_DECISIONS.ACCEPTED ? 'Accept Application with Reason' : 'Deny Application with Reason');

      const reasonInput = new TextInputBuilder()
        .setCustomId('decision_reason')
        .setLabel('Decision Reason (sent to applicant DM)')
        .setStyle(TextInputStyle.Paragraph)
        .setRequired(true)
        .setMaxLength(1000);

      modal.addComponents(new ActionRowBuilder().addComponents(reasonInput));
      return interaction.showModal(modal);
    }
  }

  // -------------------------------------------------------------------------
  // VERIFICATION
  // -------------------------------------------------------------------------
  if (namespace === 'verify') {
    if (action === 'start') {
      const modal = new ModalBuilder()
        .setCustomId('verify:submit_username')
        .setTitle('WVRP Roblox Verification');
      const input = new TextInputBuilder()
        .setCustomId('roblox_username')
        .setLabel('Enter your exact Roblox Username')
        .setStyle(TextInputStyle.Short)
        .setRequired(true)
        .setMinLength(3)
        .setMaxLength(20);
      modal.addComponents(new ActionRowBuilder().addComponents(input));
      return interaction.showModal(modal);
    }

    if (action === 'confirm') {
      await interaction.deferReply({ flags: 64 });
      const res = await verificationService.confirmVerification({
        client,
        guild: interaction.guild,
        member: interaction.member,
      });
      if (!res.ok) {
        return interaction.editReply(statusPayload({ type: 'error', title: 'Verification Pending', message: res.error }));
      }
      return interaction.editReply(statusPayload({
        type: 'success',
        title: 'Roblox Account Verified!',
        message: [
          `Linked **${res.robloxUser.username}** (\`${res.robloxUser.id}\`) to your Discord account.`,
          res.roleAssigned ? '• Verified role assigned.' : '• Verified role not configured (`ROLE_VERIFIED_ID`).',
          res.nicknameUpdated ? `• Server nickname set to \`${res.robloxUser.username}\`.` : '• Could not update nickname (check role hierarchy).',
        ].join('\n'),
      }));
    }
  }

  // -------------------------------------------------------------------------
  // MARKETPLACE
  // -------------------------------------------------------------------------
  if (namespace === 'mkt') {
    if (action === 'tos') {
      return interaction.reply(statusPayload({
        type: 'info',
        title: 'WVRP Marketplace Terms of Service',
        message: [
          '• All Marketplace inquiries are processed strictly through official **Purchase Redemption** or **Management** tickets.',
          '• **West Virginia Roleplay DOES NOT** sell access to in-game ER:LC content, weapons, vehicles, or unfair gameplay advantages.',
          '• Refunds are only issued if WVRP cannot fulfill an approved advertisement or giveaway sponsorship.',
          '• All purchases remain subject to WVRP Community & Discord Guidelines.',
        ].join('\n'),
        ephemeral: true,
      }));
    }
    if (action === 'offers') {
      const items = economyRepo.getShopItems(interaction.guildId).slice(0, 5);
      const list = items.map((it) => `• **${it.name}** (\`${it.item_key}\`) — \`$${it.price.toLocaleString()}\` — ${it.description}`).join('\n');
      return interaction.reply(statusPayload({
        type: 'info',
        title: 'WVRP Limited Time Offers & Store Items',
        message: `${list}\n\nUse \`/buy <item_key>\` for in-server collector items or open a **Purchase Redemption** ticket for community sponsorships.`,
        ephemeral: true,
      }));
    }
    if (action === 'queue') {
      return interaction.reply(statusPayload({
        type: 'info',
        title: 'Marketplace Queue & Redemption',
        message: 'To sponsor a giveaway, reserve an ad slot, or redeem a community store purchase, open a **Purchase Redemption** or **Management** ticket via the Support Center.',
        ephemeral: true,
      }));
    }
  }

  // -------------------------------------------------------------------------
  // DEPARTMENTS
  // -------------------------------------------------------------------------
  if (namespace === 'dept' && action === 'info') {
    const info = DEPARTMENT_DETAILS[arg1];
    if (!info) {
      return interaction.reply(statusPayload({ type: 'error', title: 'Department Not Found', message: 'Unknown department.', ephemeral: true }));
    }
    return interaction.reply(statusPayload({
      type: 'info',
      title: info.name,
      message: `${info.desc}\n\n**How to Join:** ${info.howToJoin}`,
      ephemeral: true,
    }));
  }

  // -------------------------------------------------------------------------
  // LOA APPROVAL BUTTONS
  // -------------------------------------------------------------------------
  if (namespace === 'loa') {
    const access = checkAccess(interaction.member, interaction.guildId, interaction.user.id, PERMISSION_LEVELS.HIGH_RANK);
    if (!access.allowed) {
      return interaction.reply(statusPayload({ type: 'error', title: 'High Rank Required', message: access.reason, ephemeral: true }));
    }
    const loaId = Number.parseInt(arg1, 10);
    const existing = staffRepo.getLoaById(loaId);
    if (!existing) {
      return interaction.reply(statusPayload({ type: 'error', title: 'LOA Not Found', message: 'Leave request record not found.', ephemeral: true }));
    }
    if (existing.status !== 'pending') {
      return interaction.reply(statusPayload({ type: 'warning', title: 'Already Reviewed', message: `LOA \`${existing.loa_code}\` is already **${existing.status}**.`, ephemeral: true }));
    }
    const nextStatus = action === 'approve' ? 'accepted' : 'denied';
    const updated = staffRepo.updateLoaStatus(existing.id, nextStatus, interaction.user.id);
    const loaLogChannel = getChannelsConfig().loaLogs || getChannelsConfig().staffLogs;
    if (nextStatus === 'accepted') {
      const loaRoleId = getRolesConfig().loa;
      if (loaRoleId && interaction.guild.roles.cache.has(loaRoleId)) {
        const m = await interaction.guild.members.fetch(updated.user_id).catch(() => null);
        if (m) await m.roles.add(loaRoleId, `LOA ${updated.loa_code} accepted`).catch(() => null);
      }
      const card = buildLoaAcceptedPayload(updated);
      await dmService.sendTrackedDm({
        client,
        guildId: interaction.guildId,
        userId: updated.user_id,
        actorId: interaction.user.id,
        eventType: 'loa_accepted',
        referenceCode: updated.loa_code,
        dedupeKey: `loa_accepted:${updated.loa_code}`,
        payload: card,
        failLogChannelId: loaLogChannel,
      });
      return interaction.update(card);
    }
    const deniedCard = buildLoaDeniedPayload(updated, interaction.user.id);
    await dmService.sendTrackedDm({
      client,
      guildId: interaction.guildId,
      userId: updated.user_id,
      actorId: interaction.user.id,
      eventType: 'loa_denied',
      referenceCode: updated.loa_code,
      dedupeKey: `loa_denied:${updated.loa_code}`,
      payload: deniedCard,
      failLogChannelId: loaLogChannel,
    });
    return interaction.update(deniedCard);
  }

  // -------------------------------------------------------------------------
  // INFRACTION CHANNEL INFO FALLBACK
  // -------------------------------------------------------------------------
  if (namespace === 'infraction' && action === 'channel_info') {
    const logChId = getChannelsConfig().infractionLogs;
    return interaction.reply(statusPayload({
      type: 'info',
      title: 'Staff Infraction Channel',
      message: logChId
        ? `Official staff infractions are logged in <#${logChId}>. Open a High Rank / Internal Affairs ticket if you wish to appeal.`
        : 'Open a **High Rank / LT Support** or **Internal Affairs** ticket if you believe this infraction was issued in error.',
      ephemeral: true,
    }));
  }

  // -------------------------------------------------------------------------
  // SESSIONS
  // -------------------------------------------------------------------------
  if (namespace === 'session') {
    if (action === 'toggle_ping') {
      const roleId = getRolesConfig().sessionPing;
      if (!roleId || !interaction.guild.roles.cache.has(roleId)) {
        return interaction.reply(statusPayload({
          type: 'warning',
          title: 'Role Not Configured',
          message: 'Ask server management to configure `ROLE_SESSION_PING_ID` in `.env` to enable session ping toggles.',
          ephemeral: true,
        }));
      }
      const hasRole = interaction.member.roles.cache.has(roleId);
      if (hasRole) {
        await interaction.member.roles.remove(roleId, 'Session notification toggle').catch(() => null);
      } else {
        await interaction.member.roles.add(roleId, 'Session notification toggle').catch(() => null);
      }
      return interaction.reply(statusPayload({
        type: 'success',
        title: hasRole ? 'Session Notifications Disabled' : 'Session Notifications Enabled',
        message: hasRole
          ? `Removed <@&${roleId}> from your roles.`
          : `Added <@&${roleId}>! You will now be notified for WVRP sessions.`,
        ephemeral: true,
      }));
    }

    if (action === 'vote') {
      const sessionId = Number.parseInt(arg1, 10);
      const session = sessionService.getSession(sessionId);
      if (!session) {
        return interaction.reply(statusPayload({ type: 'error', title: 'Session Not Found', message: 'This session poll no longer exists.', ephemeral: true }));
      }
      const { voted, count } = sessionService.toggleVote(sessionId, interaction.user.id);
      await interaction.update(buildSessionAnnouncementPayload({
        session,
        status: 'vote',
        hostId: session.host_id,
        voteCount: count,
        notes: session.notes,
      }));
      await interaction.followUp(statusPayload({
        type: 'info',
        title: voted ? 'Vote Recorded' : 'Vote Removed',
        message: voted ? `Your vote was counted! (${count}/${session.votes_required})` : `Your vote was removed. (${count}/${session.votes_required})`,
        ephemeral: true,
      }));
      return;
    }

    if (action === 'ctrl') {
      const access = checkAccess(interaction.member, interaction.guildId, interaction.user.id, PERMISSION_LEVELS.STAFF);
      if (!access.allowed) {
        return interaction.reply(statusPayload({ type: 'error', title: 'Access Denied', message: access.reason, ephemeral: true }));
      }
      const status = arg1;
      const srvRes = await erlcServerService.getServerInfo().catch(() => ({ ok: false }));
      const srv = srvRes.ok ? srvRes.server : null;
      const session = sessionService.createSession({ guildId: interaction.guildId, hostId: interaction.user.id, status });
      const targetChannelId = getChannelsConfig().sessionAnnouncements || interaction.channelId;
      const targetChannel = await client.channels.fetch(targetChannelId).catch(() => interaction.channel);
      const payload = buildSessionAnnouncementPayload({
        session,
        status,
        hostId: interaction.user.id,
        joinInfo: srv?.joinKey || null,
        serverName: srv?.name || null,
        serverOwner: srv?.ownerId ? String(srv.ownerId) : null,
        fullSince: Date.now(),
      });
      const sent = await targetChannel.send(payload);
      return interaction.reply(statusPayload({
        type: 'success',
        title: 'Session Broadcast Sent',
        message: `Posted **${status.toUpperCase()}** announcement in <#${sent.channelId}>.`,
        ephemeral: true,
      }));
    }
  }

  // -------------------------------------------------------------------------
  // MOD PANEL QUICK ACTIONS
  // -------------------------------------------------------------------------
  if (namespace === 'mod') {
    if (!isStaffMember(interaction.member)) {
      return interaction.reply(statusPayload({ type: 'error', title: 'Staff Only', message: 'Authorized WVRP staff access required.', ephemeral: true }));
    }
    if (action === 'shift_start') {
      const res = await shiftService.startShift(interaction.guildId, interaction.user.id);
      return interaction.reply(statusPayload({
        type: res.ok ? 'success' : 'warning',
        title: res.ok ? 'Shift Started' : 'Shift Already Active',
        message: res.ok ? `Your shift started${res.shift.erlc_verified ? ' (verified online in ER:LC)' : ''}.` : res.error,
        ephemeral: true,
      }));
    }
    if (action === 'shift_end') {
      const res = shiftService.endShift(interaction.guildId, interaction.user.id);
      return interaction.reply(statusPayload({
        type: res.ok ? 'success' : 'warning',
        title: res.ok ? 'Shift Ended' : 'No Active Shift',
        message: res.ok ? 'Shift ended. Duration logged.' : res.error,
        ephemeral: true,
      }));
    }
    if (action === 'shifts_active') {
      await interaction.deferReply({ flags: 64 });
      const summary = await shiftService.getOnlineStaffSummary(interaction.guildId);
      return interaction.editReply(buildShiftSummaryPayload(summary));
    }
    if (action === 'erlc_status') {
      await interaction.deferReply({ flags: 64 });
      const res = await erlcServerService.getServerInfo();
      if (!res.ok) return interaction.editReply(statusPayload({ type: 'error', title: 'ER:LC Unavailable', message: res.error }));
      return interaction.editReply(buildErlcServerInfoPayload(res));
    }
    if (action === 'watchdog_scan') {
      await interaction.deferReply({ flags: 64 });
      const res = await watchdogService.runAnalysis({ guildId: interaction.guildId });
      return interaction.editReply(statusPayload({
        type: res.ok ? 'success' : 'error',
        title: 'Watchdog Scan Complete',
        message: res.ok ? `Created **${res.created.length}** new Watchdog incident(s).` : res.error,
      }));
    }
  }

  // -------------------------------------------------------------------------
  // ER:LC PANELS
  // -------------------------------------------------------------------------
  if (namespace === 'erlc') {
    if (!isStaffMember(interaction.member)) {
      return interaction.reply(statusPayload({ type: 'error', title: 'Staff Only', message: 'Staff access required.', ephemeral: true }));
    }
    if (action === 'refresh_info') {
      await interaction.deferUpdate();
      const res = await erlcServerService.getServerInfo({ fresh: true });
      if (!res.ok) {
        return interaction.followUp(statusPayload({ type: 'error', title: 'ER:LC Error', message: res.error, ephemeral: true }));
      }
      return interaction.editReply(buildErlcServerInfoPayload(res));
    }
    if (action === 'view_players' || action === 'players_page') {
      const page = Number.parseInt(arg1 || '1', 10) || 1;
      const filter = arg2 && arg2 !== 'all' ? arg2 : null;
      await interaction.deferUpdate();
      const res = await erlcPlayerService.getPlayers();
      if (!res.ok) {
        return interaction.followUp(statusPayload({ type: 'error', title: 'ER:LC Error', message: res.error, ephemeral: true }));
      }
      return interaction.editReply(buildErlcPlayersPayload({ players: res.players, page, filterTeam: filter, cached: res.cached }));
    }
    if (action === 'view_staff') {
      await interaction.deferReply({ flags: 64 });
      const res = await erlcPlayerService.getOnlineStaff();
      if (!res.ok) return interaction.editReply(statusPayload({ type: 'error', title: 'ER:LC Error', message: res.error }));
      const lines = res.staff.length
        ? res.staff.map((s) => `• **${s.username}** — ${s.permission} (${s.team})`).join('\n')
        : 'No ER:LC staff currently online.';
      return interaction.editReply(statusPayload({ type: 'info', title: `Online ER:LC Staff (${res.staff.length})`, message: lines }));
    }
  }

  // -------------------------------------------------------------------------
  // WATCHDOG
  // -------------------------------------------------------------------------
  if (namespace === 'wd') {
    if (!isStaffMember(interaction.member)) {
      return interaction.reply(statusPayload({ type: 'error', title: 'Staff Only', message: 'Only staff may review Watchdog incidents.', ephemeral: true }));
    }
    const incidentId = Number.parseInt(arg1, 10);
    const incident = watchdogRepo.getById(incidentId);
    if (!incident) {
      return interaction.reply(statusPayload({ type: 'error', title: 'Incident Not Found', message: 'Watchdog incident record not found.', ephemeral: true }));
    }

    if (action === 'view_incident') {
      const evidence = JSON.parse(incident.evidence_json || '[]');
      const evText = evidence.map((e) => `• [${e.type}] ${JSON.stringify(e)}`).join('\n').slice(0, 1800) || 'No raw evidence entries.';
      return interaction.reply(statusPayload({
        type: 'info',
        title: `Watchdog Evidence — ${incident.incident_code}`,
        message: `**Verified Log Evidence:**\n${evText}`,
        ephemeral: true,
      }));
    }

    if (action === 'view_player') {
      return interaction.reply(statusPayload({
        type: 'info',
        title: `Watchdog Player Info — ${incident.player_username}`,
        message: `**Username:** ${incident.player_username}\n**Roblox ID:** ${incident.player_id || 'Unknown'}\n**Summary:** ${incident.summary}`,
        ephemeral: true,
      }));
    }

    if (action === 'mark_reviewed') {
      const updated = watchdogRepo.updateStatus(incident.id, WATCHDOG_STATUSES.REVIEWED, interaction.user.id, 'Marked reviewed');
      return interaction.update(buildWatchdogAlertPayload(updated));
    }

    if (action === 'dismiss') {
      const updated = watchdogRepo.updateStatus(incident.id, WATCHDOG_STATUSES.DISMISSED, interaction.user.id, 'Dismissed by staff');
      return interaction.update(buildWatchdogAlertPayload(updated));
    }

    if (action === 'escalate') {
      const updated = watchdogRepo.updateStatus(incident.id, WATCHDOG_STATUSES.ESCALATED, interaction.user.id, 'Escalated to High Rank');
      return interaction.update(buildWatchdogAlertPayload(updated));
    }
  }

  // -------------------------------------------------------------------------
  // COMMAND DIRECTORY PAGINATION
  // -------------------------------------------------------------------------
  if (namespace === 'cmd_dir' && action === 'page') {
    const category = arg1 || 'all';
    const page = Number.parseInt(arg2 || '1', 10) || 1;
    const prefix = getConfig().discord.prefix;
    return interaction.update(buildCommandDirectoryPayload({ client, prefix, selectedCategory: category, page }));
  }

  // -------------------------------------------------------------------------
  // GIVEAWAYS
  // -------------------------------------------------------------------------
  if (namespace === 'giveaway' && action === 'enter') {
    const gwId = Number.parseInt(arg1, 10);
    const gw = communityRepo.getGiveawayById(gwId);
    if (!gw || gw.ended) {
      return interaction.reply(statusPayload({ type: 'warning', title: 'Giveaway Ended', message: 'This giveaway is no longer accepting entries.', ephemeral: true }));
    }
    const { entered, count } = communityRepo.toggleGiveawayEntry(gw.id, interaction.user.id);
    await interaction.update(buildGiveawayPayload(gw, count));
    return interaction.followUp(statusPayload({
      type: 'info',
      title: entered ? 'Entered Giveaway' : 'Entry Removed',
      message: entered ? `You entered **${gw.prize}**!` : `Your entry for **${gw.prize}** was removed.`,
      ephemeral: true,
    }));
  }

  // -------------------------------------------------------------------------
  // POLLS & SUGGESTIONS
  // -------------------------------------------------------------------------
  if (namespace === 'poll' && action === 'vote') {
    const pollId = Number.parseInt(arg1, 10);
    const optIdx = Number.parseInt(arg2, 10);
    const poll = engagementRepo.getPollById(pollId);
    if (!poll || poll.closed) {
      return interaction.reply(statusPayload({ type: 'warning', title: 'Poll Closed', message: 'This poll is closed or unavailable.', ephemeral: true }));
    }
    const { action: voteAction, results } = engagementRepo.votePoll(poll.id, interaction.user.id, optIdx);
    await interaction.update(buildPollPayload(poll, results));
    return interaction.followUp(statusPayload({
      type: 'info',
      title: voteAction === 'removed' ? 'Vote Removed' : 'Vote Recorded',
      message: voteAction === 'removed' ? 'Your vote was removed.' : `Recorded vote for **Option ${optIdx + 1}** (\`${results.total}\` total).`,
      ephemeral: true,
    }));
  }

  if (namespace === 'suggest' && action === 'vote') {
    const sugId = Number.parseInt(arg1, 10);
    const sug = engagementRepo.getSuggestionById(sugId);
    if (!sug) {
      return interaction.reply(statusPayload({ type: 'error', title: 'Not Found', message: 'Suggestion record not found.', ephemeral: true }));
    }
    const val = arg2 === 'up' ? 1 : -1;
    const { action: voteAction, counts } = engagementRepo.voteSuggestion(sug.id, interaction.user.id, val);
    await interaction.update(buildSuggestionPayload(sug, counts));
    return interaction.followUp(statusPayload({
      type: 'info',
      title: voteAction === 'removed' ? 'Vote Removed' : 'Vote Counted',
      message: `Current tally: 👍 **${counts.up}** / 👎 **${counts.down}**`,
      ephemeral: true,
    }));
  }
}
