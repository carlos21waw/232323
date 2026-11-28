import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ContainerBuilder,
  SeparatorBuilder,
  SeparatorSpacingSize,
  StringSelectMenuBuilder,
  TextDisplayBuilder,
} from 'discord.js';
import { createWvrpContainer, buildV2Payload, buildBannerGallery } from '../builders/v2Builder.js';
import { getBrandingConfig, emojiPrefix } from '../../config/branding.js';
import { TICKET_CATEGORIES } from '../../../shared/constants/index.js';
import { discordTimestamp, formatDuration } from '../../utils/formatters.js';
import { isValidHttpUrl } from '../../utils/validators.js';

export function buildTicketLauncherPayload() {
  const branding = getBrandingConfig();
  const container = new ContainerBuilder().setAccentColor(branding.colors.primary);

  const topBanner = buildBannerGallery(branding.assets.topBannerUrl, `${branding.brandName} Support Center`);
  if (topBanner) container.addMediaGalleryComponents(topBanner);

  container.addTextDisplayComponents(
    new TextDisplayBuilder().setContent(
      `Welcome to the ${emojiPrefix('ticket', '🎫')}**${branding.brandName} Support Center**! Click **Get Support** and our system will direct your ticket to the right place!`
    )
  );

  container.addSeparatorComponents(new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Small));

  const optionLines = Object.values(TICKET_CATEGORIES).map(
    (c) => `${emojiPrefix('bullet', '•')}**${c.label}** — ${c.description}`
  );
  container.addTextDisplayComponents(
    new TextDisplayBuilder().setContent(['## Support Options', ...optionLines].join('\n'))
  );

  container.addSeparatorComponents(new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Small));

  container.addTextDisplayComponents(
    new TextDisplayBuilder().setContent([
      '## Guidelines',
      '• Please be respectful to the handler',
      '• Please do not constantly ping staff',
      '• Please give clear information upon opening',
      '• Please do not mis-use the ticket system',
    ].join('\n'))
  );

  const faqMenu = new ActionRowBuilder().addComponents(
    new StringSelectMenuBuilder()
      .setCustomId('ticket:faq_select')
      .setPlaceholder('Frequently Asked Questions')
      .addOptions([
        { label: 'How long do tickets take?', value: 'response_time', description: 'Typical staff response expectations.' },
        { label: 'How do I appeal a ban or infraction?', value: 'appeals', description: 'Steps to contest an in-game ban or staff infraction.' },
        { label: 'How do I apply for staff or a department?', value: 'applications', description: 'Where to submit WVRP Staff, Media, and CET apps.' },
        { label: 'How do I redeem a store purchase?', value: 'purchases', description: 'Claiming community store perks and sponsorships.' },
        { label: 'How do I report a staff member?', value: 'staff_report', description: 'Confidential Internal Affairs & Management reporting.' },
      ])
  );
  container.addActionRowComponents(faqMenu);

  container.addSeparatorComponents(new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Small));

  const getSupportRow = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId('ticket:get_support')
      .setLabel('Get Support')
      .setEmoji('🎫')
      .setStyle(ButtonStyle.Primary)
  );
  container.addActionRowComponents(getSupportRow);

  const bottomBanner = buildBannerGallery(branding.assets.bottomBannerUrl, `${branding.brandName} Footer Banner`);
  if (bottomBanner) container.addMediaGalleryComponents(bottomBanner);

  return buildV2Payload({ containers: [container] });
}

export function buildTicketCategorySelectPayload() {
  const branding = getBrandingConfig();
  const options = Object.values(TICKET_CATEGORIES).map((c) => ({
    label: c.label,
    value: c.id,
    description: c.description.slice(0, 100),
  }));

  const row = new ActionRowBuilder().addComponents(
    new StringSelectMenuBuilder()
      .setCustomId('ticket:open_select')
      .setPlaceholder('Select a support option...')
      .addOptions(options)
  );

  const container = createWvrpContainer({
    title: `${emojiPrefix('ticket', '🎫')}Select a Support Category`,
    body: 'Choose the support department that best matches your inquiry to open a private ticket channel.',
    color: branding.colors.primary,
    actionRows: [row],
  });

  return buildV2Payload({ containers: [container], ephemeral: true });
}

// 1. Ticket Opened
export function buildTicketOpenedPayload(ticket, opener) {
  const branding = getBrandingConfig();
  const cat = TICKET_CATEGORIES[ticket.category] || TICKET_CATEGORIES.general;
  const container = createWvrpContainer({
    title: `${emojiPrefix('ticket', '🎫')}Ticket Opened — ${ticket.ticket_code}`,
    subtitle: `${branding.brandName} • ${cat.label}`,
    body: [
      `**Ticket Code:** \`${ticket.ticket_code}\``,
      `**Opened By:** <@${ticket.opener_id}> (${opener?.tag || ticket.opener_id})`,
      `**Category:** ${cat.label}`,
      `**Priority:** \`${String(ticket.priority || 'normal').toUpperCase()}\``,
      ticket.subject ? `**Subject:** ${ticket.subject}` : null,
      `**Opened At:** ${discordTimestamp(ticket.created_at || Date.now(), 'F')}`,
    ].filter(Boolean).join('\n'),
    color: branding.colors.primary,
    showLogo: true,
  });
  return buildV2Payload({ containers: [container] });
}

export function buildTicketChannelPayload(ticket, opener) {
  const branding = getBrandingConfig();
  const cat = TICKET_CATEGORIES[ticket.category] || TICKET_CATEGORIES.general;
  const isClosed = ticket.status === 'closed';

  const row1 = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`ticket:claim:${ticket.id}`)
      .setLabel(ticket.claimed_by ? 'Unclaim' : 'Claim')
      .setStyle(ticket.claimed_by ? ButtonStyle.Secondary : ButtonStyle.Primary)
      .setDisabled(isClosed),
    new ButtonBuilder()
      .setCustomId(`ticket:escalate:${ticket.id}`)
      .setLabel(ticket.escalated ? 'Escalated' : 'Escalate')
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(isClosed || Boolean(ticket.escalated)),
    new ButtonBuilder()
      .setCustomId(`ticket:toggle_ai:${ticket.id}`)
      .setLabel(ticket.ai_paused ? 'Resume AI' : 'Pause AI')
      .setStyle(ticket.ai_paused ? ButtonStyle.Success : ButtonStyle.Secondary)
      .setDisabled(isClosed),
    new ButtonBuilder()
      .setCustomId(`ticket:close_request:${ticket.id}`)
      .setLabel('Close Request')
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(isClosed),
    new ButtonBuilder()
      .setCustomId(`ticket:close:${ticket.id}`)
      .setLabel('Close Ticket')
      .setStyle(ButtonStyle.Danger)
      .setDisabled(isClosed)
  );

  const row2 = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`ticket:priority_up:${ticket.id}`)
      .setLabel('Priority +')
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(isClosed || ticket.priority === 'urgent'),
    new ButtonBuilder()
      .setCustomId(`ticket:priority_down:${ticket.id}`)
      .setLabel('Priority -')
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(isClosed || ticket.priority === 'low'),
    new ButtonBuilder()
      .setCustomId(`ticket:request_info:${ticket.id}`)
      .setLabel('Request Info')
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(isClosed),
    new ButtonBuilder()
      .setCustomId(`ticket:mark_pending:${ticket.id}`)
      .setLabel(ticket.status === 'pending' ? 'Reopen Active' : 'Mark Pending')
      .setStyle(ticket.status === 'pending' ? ButtonStyle.Success : ButtonStyle.Secondary)
      .setDisabled(isClosed),
    new ButtonBuilder()
      .setCustomId(`ticket:assign_mgmt:${ticket.id}`)
      .setLabel('Assign Mgmt')
      .setStyle(ButtonStyle.Primary)
      .setDisabled(isClosed)
  );

  const statusLines = [
    `**Ticket ID:** \`${ticket.ticket_code}\``,
    `**Category:** ${cat.label}`,
    `**Status:** \`${String(ticket.status || 'open').toUpperCase()}\`${ticket.pending_info ? ' *(Awaiting Opener Info)*' : ''}`,
    `**Opened By:** <@${ticket.opener_id}> (${opener?.tag || ticket.opener_id})`,
    `**Priority:** \`${String(ticket.priority || 'normal').toUpperCase()}\``,
    `**Claimed By:** ${ticket.claimed_by ? `<@${ticket.claimed_by}>` : '*Unclaimed*'}`,
    ticket.assigned_management_id ? `**Assigned Management:** <@${ticket.assigned_management_id}>` : null,
    `**AI Assistant:** ${ticket.ai_paused ? 'Paused / Disabled' : 'Active'}`,
  ].filter(Boolean);
  if (ticket.subject) statusLines.push(`**Subject:** ${ticket.subject}`);
  if (ticket.linked_application_id) statusLines.push(`**Linked Application ID:** #${ticket.linked_application_id}`);

  const container = createWvrpContainer({
    title: `${emojiPrefix('ticket', '🎫')}Support Ticket — ${ticket.ticket_code}`,
    subtitle: `${branding.brandName} • ${cat.label}`,
    body: statusLines.join('\n'),
    color: ticket.escalated ? branding.colors.danger : ticket.status === 'pending' ? branding.colors.warning : branding.colors.primary,
    showLogo: true,
    actionRows: [row1, row2],
  });

  return buildV2Payload({ containers: [container] });
}

// 2. Staff Member Claims Ticket
export function buildTicketClaimedPayload(ticket, staffId) {
  const branding = getBrandingConfig();
  const container = createWvrpContainer({
    title: `${emojiPrefix('shield', '🛡️')}Ticket Claimed`,
    body: `<@${staffId}> has claimed ticket \`${ticket.ticket_code}\` and is now the active handler.`,
    color: branding.colors.success,
  });
  return buildV2Payload({ containers: [container] });
}

// 3. Staff Member Unclaims Ticket
export function buildTicketUnclaimedPayload(ticket, staffId) {
  const branding = getBrandingConfig();
  const container = createWvrpContainer({
    title: `${emojiPrefix('ticket', '🎫')}Ticket Unclaimed`,
    body: `<@${staffId}> released ticket \`${ticket.ticket_code}\`. It is now open for another authorized staff member to claim.`,
    color: branding.colors.neutral,
  });
  return buildV2Payload({ containers: [container] });
}

// 4. Ticket Escalated
export function buildTicketEscalatedPayload(ticket, actorId, reason = null, mentionRoleId = null) {
  const branding = getBrandingConfig();
  const lines = [
    actorId
      ? `<@${actorId}> escalated ticket \`${ticket.ticket_code}\` for **High Rank / Management** review.`
      : `Ticket \`${ticket.ticket_code}\` was automatically escalated for **High Rank / Management** review.`,
    reason ? `**Reason:** ${reason}` : null,
    mentionRoleId ? `**Alerted Team:** <@&${mentionRoleId}>` : null,
    '-# Automated AI replies have been paused so human leadership can take over cleanly.',
  ].filter(Boolean);

  const container = createWvrpContainer({
    title: `${emojiPrefix('siren', '🚨')}Ticket Escalated`,
    body: lines.join('\n'),
    color: branding.colors.danger,
  });
  return buildV2Payload({ containers: [container] });
}

// 5. Ticket Assigned to Management
export function buildTicketAssignedManagementPayload(ticket, actorId, managerId) {
  const branding = getBrandingConfig();
  const container = createWvrpContainer({
    title: `${emojiPrefix('crown', '👑')}Ticket Assigned to Management`,
    body: managerId
      ? `<@${actorId}> assigned ticket \`${ticket.ticket_code}\` to Management member <@${managerId}> for senior handling.`
      : `<@${actorId}> assigned ticket \`${ticket.ticket_code}\` to the **WVRP Management Queue**.`,
    color: branding.colors.secondary,
  });
  return buildV2Payload({ containers: [container] });
}

// 6 & 7. Staff Member Added / Removed
export function buildTicketMemberChangePayload({ ticket, targetId, actorId, added = true }) {
  const branding = getBrandingConfig();
  const container = createWvrpContainer({
    title: added ? 'Staff / Member Added to Ticket' : 'Staff / Member Removed from Ticket',
    body: added
      ? `<@${targetId}> was granted access to ticket \`${ticket.ticket_code}\` by <@${actorId}>.`
      : `<@${targetId}> was removed from ticket \`${ticket.ticket_code}\` by <@${actorId}>.`,
    color: added ? branding.colors.success : branding.colors.neutral,
  });
  return buildV2Payload({ containers: [container] });
}

// 8 & 9. Ticket Priority Increased / Decreased / Updated
export function buildTicketPriorityPayload(ticket, actorId, priority, previousPriority = null) {
  const branding = getBrandingConfig();
  const order = ['low', 'normal', 'high', 'urgent'];
  const normalized = String(priority || 'normal').toLowerCase();
  const prevIdx = previousPriority ? order.indexOf(String(previousPriority).toLowerCase()) : -1;
  const nextIdx = order.indexOf(normalized);

  let title = 'Ticket Priority Updated';
  let verb = 'updated';
  if (prevIdx >= 0 && nextIdx > prevIdx) {
    title = 'Ticket Priority Increased';
    verb = 'increased';
  } else if (prevIdx >= 0 && nextIdx < prevIdx) {
    title = 'Ticket Priority Decreased';
    verb = 'decreased';
  }

  const color = normalized === 'urgent' || normalized === 'high'
    ? branding.colors.danger
    : normalized === 'low'
      ? branding.colors.neutral
      : branding.colors.primary;

  const container = createWvrpContainer({
    title,
    body: `<@${actorId}> ${verb} ticket \`${ticket.ticket_code}\` priority${previousPriority ? ` from **${String(previousPriority).toUpperCase()}**` : ''} to **${normalized.toUpperCase()}**.`,
    color,
  });
  return buildV2Payload({ containers: [container] });
}

export function buildTicketPriorityIncreasedPayload(ticket, actorId, priority, previousPriority = 'normal') {
  return buildTicketPriorityPayload(ticket, actorId, priority, previousPriority);
}

export function buildTicketPriorityDecreasedPayload(ticket, actorId, priority, previousPriority = 'high') {
  return buildTicketPriorityPayload(ticket, actorId, priority, previousPriority);
}

// 10. Ticket Renamed
export function buildTicketRenamedPayload(ticket, actorId, newName) {
  const branding = getBrandingConfig();
  const container = createWvrpContainer({
    title: 'Ticket Channel Renamed',
    body: `<@${actorId}> renamed ticket \`${ticket.ticket_code}\` channel to **#${newName}**.`,
    color: branding.colors.primary,
  });
  return buildV2Payload({ containers: [container] });
}

// 11, 12, 13, 14. AI Assistant Enabled / Disabled / Paused / Resumed
export function buildTicketAiEnabledPayload(ticket, actorId) {
  const branding = getBrandingConfig();
  const container = createWvrpContainer({
    title: `${emojiPrefix('ai', '🤖')}AI Assistant Enabled`,
    body: `<@${actorId}> **enabled** the AI Support Assistant for ticket \`${ticket.ticket_code}\`.`,
    color: branding.colors.success,
  });
  return buildV2Payload({ containers: [container] });
}

export function buildTicketAiDisabledPayload(ticket, actorId) {
  const branding = getBrandingConfig();
  const container = createWvrpContainer({
    title: `${emojiPrefix('ai', '🤖')}AI Assistant Disabled`,
    body: `<@${actorId}> **disabled** automated AI Support Assistant replies in ticket \`${ticket.ticket_code}\`.`,
    color: branding.colors.neutral,
  });
  return buildV2Payload({ containers: [container] });
}

export function buildTicketAiStatePayload(ticket, actorId, paused) {
  const branding = getBrandingConfig();
  const container = createWvrpContainer({
    title: `${emojiPrefix('ai', '🤖')}${paused ? 'AI Assistant Paused' : 'AI Assistant Resumed'}`,
    body: paused
      ? `<@${actorId}> **paused** automated AI responses in ticket \`${ticket.ticket_code}\` for direct human handling.`
      : `<@${actorId}> **resumed** automated AI support responses in ticket \`${ticket.ticket_code}\`.`,
    color: paused ? branding.colors.warning : branding.colors.success,
  });
  return buildV2Payload({ containers: [container] });
}

// 15. Staff Requests Additional Information
export function buildTicketInfoRequestedPayload(ticket, actorId, details = null) {
  const branding = getBrandingConfig();
  const container = createWvrpContainer({
    title: `${emojiPrefix('reason', '📝')}Additional Information Requested`,
    body: [
      `<@${actorId}> marked ticket \`${ticket.ticket_code}\` as awaiting more information from <@${ticket.opener_id}>.`,
      details ? `**Requested Details:** ${details}` : 'Please reply in this channel with the requested screenshots, usernames, or clarification.',
    ].join('\n'),
    color: branding.colors.warning,
  });
  return buildV2Payload({ containers: [container] });
}

// 16. Ticket Marked Pending
export function buildTicketMarkedPendingPayload(ticket, actorId, reason = null) {
  const branding = getBrandingConfig();
  const container = createWvrpContainer({
    title: `${emojiPrefix('hourglass', '⏳')}Ticket Marked Pending`,
    body: [
      `<@${actorId}> placed ticket \`${ticket.ticket_code}\` in **PENDING** status.`,
      reason ? `**Note:** ${reason}` : 'Waiting on follow-up or external verification before final resolution.',
    ].join('\n'),
    color: branding.colors.warning,
  });
  return buildV2Payload({ containers: [container] });
}

// 17. Ticket Reopened
export function buildTicketReopenedPayload(ticket, actorId, reason = null) {
  const branding = getBrandingConfig();
  const container = createWvrpContainer({
    title: `${emojiPrefix('check', '🔓')}Ticket Reopened`,
    body: [
      `<@${actorId}> reopened ticket \`${ticket.ticket_code}\` to **ACTIVE / OPEN** status.`,
      reason ? `**Reason:** ${reason}` : null,
    ].filter(Boolean).join('\n'),
    color: branding.colors.success,
  });
  return buildV2Payload({ containers: [container] });
}

// 18. Ticket Closure Requested
export function buildCloseRequestPayload(ticket, requesterId) {
  const branding = getBrandingConfig();
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`ticket:confirm_close:${ticket.id}`)
      .setLabel('Accept & Close')
      .setStyle(ButtonStyle.Danger),
    new ButtonBuilder()
      .setCustomId(`ticket:cancel_close:${ticket.id}`)
      .setLabel('Keep Ticket Open')
      .setStyle(ButtonStyle.Secondary)
  );
  const container = createWvrpContainer({
    title: 'Ticket Closure Requested',
    body: `<@${requesterId}> has requested to close ticket \`${ticket.ticket_code}\`. Please confirm below if your issue has been resolved.`,
    color: branding.colors.warning,
    actionRows: [row],
  });
  return buildV2Payload({ containers: [container] });
}

// 19. Ticket Closed
export function buildTicketClosedSummaryPayload({
  ticket,
  closedById,
  handledById = null,
  openedAt,
  closedAt,
  durationMs = 0,
  messagesCount = 0,
  transcriptUrl = null,
}) {
  const branding = getBrandingConfig();
  const cat = TICKET_CATEGORIES[ticket.category] || TICKET_CATEGORIES.general;

  const container = new ContainerBuilder().setAccentColor(branding.colors.neutral);

  container.addTextDisplayComponents(
    new TextDisplayBuilder().setContent([
      `## Ticket #${ticket.ticket_code} — ${cat.label}`,
      `**${cat.label}** ticket in **${branding.brandName}** has been closed.`,
      `↳ **Handled By:** ${emojiPrefix('userCard', '🪪')}${handledById ? `<@${handledById}>` : '*Unclaimed*'}`,
      `↳ **Closed By:** ${emojiPrefix('userCard', '🪪')}<@${closedById}>`,
    ].join('\n'))
  );

  container.addSeparatorComponents(new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Small));

  container.addTextDisplayComponents(
    new TextDisplayBuilder().setContent([
      `${emojiPrefix('clock', '🕒')}**Opened:** ${discordTimestamp(openedAt || ticket.created_at, 'F')}`,
      `${emojiPrefix('clock', '🕒')}**Closed:** ${discordTimestamp(closedAt || Date.now(), 'R')}`,
      `${emojiPrefix('hourglass', '⏳')}**Duration:** \`${formatDuration(durationMs)}\``,
      `${emojiPrefix('ticket', '🎫')}**Messages Sent:** \`${messagesCount} messages\``,
    ].join('\n'))
  );

  if (isValidHttpUrl(transcriptUrl)) {
    container.addActionRowComponents(
      new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setLabel('Online Transcript')
          .setStyle(ButtonStyle.Link)
          .setURL(transcriptUrl)
      )
    );
  }

  return buildV2Payload({ containers: [container] });
}

export function buildIdleWarningPayload(ticket, idleDurationText) {
  const branding = getBrandingConfig();
  const row = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`ticket:keep_open:${ticket.id}`)
      .setLabel('Keep Open')
      .setStyle(ButtonStyle.Success),
    new ButtonBuilder()
      .setCustomId(`ticket:confirm_close:${ticket.id}`)
      .setLabel('Close Now')
      .setStyle(ButtonStyle.Danger)
  );
  const container = createWvrpContainer({
    title: `${emojiPrefix('warn', '⚠️')}Inactive Ticket Notice`,
    body: `Hello <@${ticket.opener_id}>, ticket \`${ticket.ticket_code}\` has been inactive for **${idleDurationText}**.\nLast activity: ${discordTimestamp(ticket.last_activity_at, 'R')}. Please reply or confirm below if you still need assistance.`,
    color: branding.colors.warning,
    actionRows: [row],
  });
  return buildV2Payload({ containers: [container] });
}

export function buildTicketGreetingPayload(ticket, opener, introText = null) {
  const branding = getBrandingConfig();
  const cat = TICKET_CATEGORIES[ticket.category] || TICKET_CATEGORIES.general;
  const body = introText || [
    `Hello <@${ticket.opener_id}>, welcome to **${cat.label}**!`,
    'Please share a clear description of your request along with any relevant usernames, case codes, or screenshots.',
    'Our Community Support Assistant can answer general questions right away, and human staff will assist shortly.',
  ].join('\n');

  const container = createWvrpContainer({
    title: `${emojiPrefix('ai', '🤖')}Support Greeting — ${cat.label}`,
    subtitle: `${branding.brandName} • Ticket \`${ticket.ticket_code}\` (${opener?.tag || ticket.opener_id})`,
    body,
    color: branding.colors.primary,
  });
  return buildV2Payload({ containers: [container] });
}
