import {
  ActionRowBuilder,
  ButtonBuilder,
  ButtonStyle,
  ContainerBuilder,
  SeparatorBuilder,
  SeparatorSpacingSize,
  TextDisplayBuilder,
} from 'discord.js';
import { createWvrpContainer, buildV2Payload, buildBannerGallery } from '../builders/v2Builder.js';
import { getBrandingConfig, emojiPrefix } from '../../config/branding.js';
import { discordTimestamp, formatDuration } from '../../utils/formatters.js';
import { isValidHttpUrl } from '../../utils/validators.js';

function capFirst(str) {
  const s = String(str || '');
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : '';
}

export function buildModPanelPayload(actorId) {
  const branding = getBrandingConfig();
  const row1 = new ActionRowBuilder().addComponents(
    new ButtonBuilder().setCustomId('mod:shift_start').setLabel('Start Shift').setStyle(ButtonStyle.Success),
    new ButtonBuilder().setCustomId('mod:shift_end').setLabel('End Shift').setStyle(ButtonStyle.Danger),
    new ButtonBuilder().setCustomId('mod:shifts_active').setLabel('Active Shifts').setStyle(ButtonStyle.Primary),
    new ButtonBuilder().setCustomId('mod:erlc_status').setLabel('ER:LC Status').setStyle(ButtonStyle.Secondary),
    new ButtonBuilder().setCustomId('mod:watchdog_scan').setLabel('Run Watchdog').setStyle(ButtonStyle.Secondary)
  );

  const container = createWvrpContainer({
    title: `${emojiPrefix('shield', '🛡️')}${branding.brandName} — Staff Moderator Panel`,
    subtitle: `Authenticated Staff Member: <@${actorId}>`,
    body: [
      'Use the quick-access controls below for shift management, live ER:LC status, and Watchdog checks.',
      '• Use `/infract` and `/infraction` for staff disciplinary cases.',
      '• Use `/promote` and `/promotion` for rank advancements.',
      '• Use `/loa` for Leave of Absence requests and approvals.',
      '• Use `/erlc` for live server control and player oversight.',
    ].join('\n'),
    color: branding.colors.primary,
    showLogo: true,
    actionRows: [row1],
  });

  return buildV2Payload({ containers: [container], ephemeral: true });
}

export function buildInfractionCardPayload(infraction, rolesRemoved = [], { guildId = null, infractionChannelId = null } = {}) {
  const branding = getBrandingConfig();
  const container = new ContainerBuilder()
    .setAccentColor(infraction.revoked ? branding.colors.neutral : branding.colors.danger);

  const topBanner = buildBannerGallery(branding.assets.topBannerUrl, `${branding.brandName} Infractions`);
  if (topBanner) container.addMediaGalleryComponents(topBanner);

  container.addTextDisplayComponents(
    new TextDisplayBuilder().setContent(
      `> ${emojiPrefix('warn', '🛡️')}<@${infraction.target_user_id}>, a staff infraction has been issued to you for your recent actions. Please review the details below and open a ticket if you feel it is incorrect.`
    )
  );

  container.addSeparatorComponents(new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Small));

  const detailLines = [
    `${emojiPrefix('userCard', '🪪')}**User** - <@${infraction.target_user_id}>`,
    `${emojiPrefix('infraction', '🔨')}**Infraction** - ${capFirst(infraction.type)}`,
    `${emojiPrefix('reason', '📌')}**Reason** - ${infraction.reason}`,
  ];
  if (rolesRemoved.length > 0) {
    detailLines.push(`**Roles Removed** - ${rolesRemoved.map((r) => `<@&${r}>`).join(', ')}`);
  }
  if (infraction.revoked) {
    detailLines.push(`**Status** - REVOKED by <@${infraction.revoked_by}> (${infraction.revoke_reason})`);
  }

  container.addTextDisplayComponents(new TextDisplayBuilder().setContent(detailLines.join('\n')));
  container.addSeparatorComponents(new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Small));

  container.addTextDisplayComponents(
    new TextDisplayBuilder().setContent(
      `-# Infraction ID - \`${infraction.case_code}\`\n-# Infracted by - <@${infraction.issuer_user_id}>`
    )
  );

  const channelUrl = guildId && infractionChannelId
    ? `https://discord.com/channels/${guildId}/${infractionChannelId}`
    : null;

  const btn = channelUrl && isValidHttpUrl(channelUrl)
    ? new ButtonBuilder()
        .setLabel('Infraction Channel')
        .setStyle(ButtonStyle.Link)
        .setURL(channelUrl)
    : new ButtonBuilder()
        .setCustomId(`infraction:channel_info:${infraction.case_code}`)
        .setLabel('Infraction Channel')
        .setStyle(ButtonStyle.Secondary);

  container.addActionRowComponents(new ActionRowBuilder().addComponents(btn));

  const bottomBanner = buildBannerGallery(branding.assets.bottomBannerUrl, `${branding.brandName} Footer Banner`);
  if (bottomBanner) container.addMediaGalleryComponents(bottomBanner);

  return buildV2Payload({ containers: [container] });
}

export function buildPromotionCardPayload(promo) {
  const branding = getBrandingConfig();
  const container = new ContainerBuilder()
    .setAccentColor(promo.revoked ? branding.colors.neutral : (promo.action_type === 'demotion' ? branding.colors.warning : branding.colors.success));

  const topBanner = buildBannerGallery(branding.assets.topBannerUrl, `${branding.brandName} Promotions`);
  if (topBanner) container.addMediaGalleryComponents(topBanner);

  const leadText = promo.action_type === 'demotion'
    ? `> ${emojiPrefix('warn', '📋')}<@${promo.target_user_id}>, a rank change has been issued for your staff position. Please review the details below.`
    : `> ${emojiPrefix('crown', '🎉')}<@${promo.target_user_id}>, a promotion has been issued to you for your recent work. Congratulations on this promotion and keep up the good work.`;

  container.addTextDisplayComponents(new TextDisplayBuilder().setContent(leadText));
  container.addSeparatorComponents(new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Small));

  const lines = [
    `${emojiPrefix('userCard', '🪪')}**User** - <@${promo.target_user_id}>`,
    promo.old_rank ? `**Previous Rank** - ${promo.old_rank}` : null,
    `${emojiPrefix('rank', '🎖️')}**Rank** - ${promo.new_rank}`,
    `${emojiPrefix('reason', '📌')}**Reason** - ${promo.reason}`,
    promo.revoked ? `**Status** - REVOKED by <@${promo.revoked_by}> (${promo.revoke_reason})` : null,
  ].filter(Boolean);

  container.addTextDisplayComponents(new TextDisplayBuilder().setContent(lines.join('\n')));
  container.addSeparatorComponents(new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Small));

  container.addTextDisplayComponents(
    new TextDisplayBuilder().setContent(
      `-# Promotion ID - \`${promo.promo_code}\`\n-# Promoted by ID - \`${promo.issuer_user_id}\``
    )
  );

  const bottomBanner = buildBannerGallery(branding.assets.bottomBannerUrl, `${branding.brandName} Footer Banner`);
  if (bottomBanner) container.addMediaGalleryComponents(bottomBanner);

  return buildV2Payload({ containers: [container] });
}

export function buildStaffFeedbackPayload({ targetStaffId, authorId, rating, comments }) {
  const branding = getBrandingConfig();
  const container = new ContainerBuilder().setAccentColor(branding.colors.primary);

  const topBanner = buildBannerGallery(branding.assets.topBannerUrl, `${branding.brandName} Staff Feedback`);
  if (topBanner) container.addMediaGalleryComponents(topBanner);

  container.addSeparatorComponents(new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Small));
  container.addTextDisplayComponents(
    new TextDisplayBuilder().setContent([
      '## Staff Feedback',
      `${emojiPrefix('userCard', '🪪')}**Staff Member:** <@${targetStaffId}>`,
      `${emojiPrefix('people', '👤')}**Rated By:** <@${authorId}>`,
      `${emojiPrefix('infraction', '📈')}**Rating:** ${rating}/5`,
      `${emojiPrefix('reason', '📌')}**Comment:** ${comments}`,
    ].join('\n'))
  );
  container.addSeparatorComponents(new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Small));

  const bottomBanner = buildBannerGallery(branding.assets.bottomBannerUrl, `${branding.brandName} Footer Banner`);
  if (bottomBanner) container.addMediaGalleryComponents(bottomBanner);

  return buildV2Payload({ containers: [container] });
}

export function buildInfractionRevokedDmPayload(infraction, revokeReason, actorId) {
  const branding = getBrandingConfig();
  const container = new ContainerBuilder().setAccentColor(branding.colors.success);

  const topBanner = buildBannerGallery(branding.assets.topBannerUrl, `${branding.brandName} Infraction Revoked`);
  if (topBanner) container.addMediaGalleryComponents(topBanner);

  container.addTextDisplayComponents(
    new TextDisplayBuilder().setContent([
      `## ${emojiPrefix('check', '✅')}Staff Infraction Revoked`,
      `-# ${branding.brandName} • Disciplinary Record Update`,
      `<@${infraction.target_user_id}>, your staff infraction (\`${infraction.case_code}\`) has been **REVOKED**.`,
    ].join('\n'))
  );
  container.addSeparatorComponents(new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Small));
  container.addTextDisplayComponents(
    new TextDisplayBuilder().setContent([
      `${emojiPrefix('infraction', '🔨')}**Original Infraction:** ${capFirst(infraction.type)}`,
      `${emojiPrefix('reason', '📌')}**Revocation Reason:** ${revokeReason || infraction.revoke_reason || 'Reviewed by High Rank+'}`,
      `👮 **Revoked By:** <@${actorId || infraction.revoked_by}>`,
      `${emojiPrefix('clock', '🕒')}**Date:** ${discordTimestamp(infraction.revoked_at || Date.now(), 'F')}`,
    ].join('\n'))
  );
  container.addSeparatorComponents(new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Small));

  const bottomBanner = buildBannerGallery(branding.assets.bottomBannerUrl, `${branding.brandName} Footer Banner`);
  if (bottomBanner) container.addMediaGalleryComponents(bottomBanner);

  return buildV2Payload({ containers: [container] });
}

export function buildPromotionRevokedDmPayload(promo, revokeReason, actorId) {
  const branding = getBrandingConfig();
  const container = new ContainerBuilder().setAccentColor(branding.colors.warning);

  const topBanner = buildBannerGallery(branding.assets.topBannerUrl, `${branding.brandName} Rank Record Update`);
  if (topBanner) container.addMediaGalleryComponents(topBanner);

  container.addTextDisplayComponents(
    new TextDisplayBuilder().setContent([
      `## ${emojiPrefix('warn', '📋')}Promotion Record Revoked`,
      `-# ${branding.brandName} • Staff Roster Update`,
      `<@${promo.target_user_id}>, promotion record \`${promo.promo_code}\` (**${promo.new_rank}**) has been **REVOKED**.`,
    ].join('\n'))
  );
  container.addSeparatorComponents(new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Small));
  container.addTextDisplayComponents(
    new TextDisplayBuilder().setContent([
      `${emojiPrefix('rank', '🎖️')}**Recorded Rank:** ${promo.new_rank}`,
      `${emojiPrefix('reason', '📌')}**Revocation Reason:** ${revokeReason || promo.revoke_reason || 'Updated by Management'}`,
      `👮 **Revoked By:** <@${actorId || promo.revoked_by}>`,
      `${emojiPrefix('clock', '🕒')}**Date:** ${discordTimestamp(promo.revoked_at || Date.now(), 'F')}`,
    ].join('\n'))
  );
  container.addSeparatorComponents(new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Small));

  const bottomBanner = buildBannerGallery(branding.assets.bottomBannerUrl, `${branding.brandName} Footer Banner`);
  if (bottomBanner) container.addMediaGalleryComponents(bottomBanner);

  return buildV2Payload({ containers: [container] });
}

export function buildLoaAcceptedPayload(loa) {
  const branding = getBrandingConfig();
  const container = new ContainerBuilder().setAccentColor(branding.colors.success);

  container.addTextDisplayComponents(
    new TextDisplayBuilder().setContent(`## ✓ Leave of Absence Accepted — \`${loa.loa_code || 'LOA'}\`\n-# ${branding.brandName}`)
  );
  container.addSeparatorComponents(new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Small));
  container.addTextDisplayComponents(
    new TextDisplayBuilder().setContent([
      `${emojiPrefix('calendar', '📅')}**From:** \`${loa.from_date}\``,
      `${emojiPrefix('calendar', '📅')}**Until:** \`${loa.until_date}\` · ${loa.days} day${loa.days === 1 ? '' : 's'}`,
      `📁 **Reason:** ${loa.reason}`,
      `👮 **Reviewed By:** <@${loa.reviewer_id}>`,
      `${emojiPrefix('clock', '🕒')}**Reviewed On:** ${discordTimestamp(loa.reviewed_at || Date.now(), 'F')}`,
    ].join('\n'))
  );
  container.addSeparatorComponents(new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Small));
  container.addTextDisplayComponents(
    new TextDisplayBuilder().setContent('-# You have been given the leave of absence role. It is removed when your leave ends.')
  );

  return buildV2Payload({ containers: [container] });
}

export function buildLoaDeniedPayload(loa, actorId = null) {
  const branding = getBrandingConfig();
  const container = new ContainerBuilder().setAccentColor(branding.colors.danger);

  container.addTextDisplayComponents(
    new TextDisplayBuilder().setContent(`## ✕ Leave of Absence Denied — \`${loa.loa_code || 'LOA'}\`\n-# ${branding.brandName}`)
  );
  container.addSeparatorComponents(new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Small));
  container.addTextDisplayComponents(
    new TextDisplayBuilder().setContent([
      `${emojiPrefix('calendar', '📅')}**Requested Dates:** \`${loa.from_date}\` → \`${loa.until_date}\` (${loa.days} day${loa.days === 1 ? '' : 's'})`,
      `📁 **Original Reason:** ${loa.reason}`,
      `👮 **Reviewed By:** <@${actorId || loa.reviewer_id}>`,
      `${emojiPrefix('clock', '🕒')}**Reviewed On:** ${discordTimestamp(loa.reviewed_at || Date.now(), 'F')}`,
    ].join('\n'))
  );
  container.addSeparatorComponents(new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Small));
  container.addTextDisplayComponents(
    new TextDisplayBuilder().setContent('-# Contact High Rank or Management in a support ticket if you need to submit revised dates.')
  );

  return buildV2Payload({ containers: [container] });
}

export function buildShiftPausedDmPayload() {
  const branding = getBrandingConfig();
  const container = new ContainerBuilder().setAccentColor(branding.colors.warning);
  container.addTextDisplayComponents(
    new TextDisplayBuilder().setContent(`## ☕ Your Shift Was Paused\n-# ${branding.brandName}`)
  );
  container.addSeparatorComponents(new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Small));
  container.addTextDisplayComponents(
    new TextDisplayBuilder().setContent(
      `You left the in-game server while on shift, so your shift has been paused and isn't counting.\n${emojiPrefix('clock', '🕒')}Rejoin ${discordTimestamp(Date.now(), 'R')} and it will carry on automatically. If you don't, it will be ended.`
    )
  );
  return buildV2Payload({ containers: [container] });
}

export function buildShiftResumedDmPayload() {
  const branding = getBrandingConfig();
  const container = new ContainerBuilder().setAccentColor(branding.colors.success);
  container.addTextDisplayComponents(
    new TextDisplayBuilder().setContent(`## ▶️ Your Shift Was Resumed\n-# ${branding.brandName}`)
  );
  container.addSeparatorComponents(new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Small));
  container.addTextDisplayComponents(
    new TextDisplayBuilder().setContent("You're back in the in-game server, so your shift has carried on.")
  );
  return buildV2Payload({ containers: [container] });
}

export function buildShiftSummaryPayload({ activeShifts, inGameStaff, erlcAvailable, erlcError }) {
  const branding = getBrandingConfig();
  const activeLines = activeShifts.length > 0
    ? activeShifts.map((s) => `• <@${s.user_id}> — **${s.department}** (started ${discordTimestamp(s.started_at, 'R')}${s.paused ? ' • **PAUSED**' : ''}${s.erlc_verified ? ' • ER:LC Verified' : ''})`).join('\n')
    : '*No active Discord shifts logged right now.*';

  let erlcLines = '';
  if (!erlcAvailable) {
    erlcLines = `*ER:LC API unavailable: ${erlcError}*`;
  } else if (inGameStaff.length === 0) {
    erlcLines = '*No in-game ER:LC staff currently online.*';
  } else {
    erlcLines = inGameStaff.map((p) => (
      `• **${p.username}** (\`${p.permission}\` • ${p.team})` +
      (p.discordId ? ` → Linked: <@${p.discordId}>` : ' → *Unlinked Roblox ID*')
    )).join('\n');
  }

  const container = createWvrpContainer({
    title: `${emojiPrefix('shield', '🛡️')}WVRP Active Staff & Shifts`,
    sections: [
      { text: `### Active Discord Shifts (${activeShifts.length})\n${activeLines}` },
      { dividerBefore: true, text: `### Online ER:LC Staff (${inGameStaff.length})\n${erlcLines}` },
    ],
    color: branding.colors.primary,
    showLogo: true,
  });

  return buildV2Payload({ containers: [container] });
}

export function buildStaffOfTheWeekPayload(rows) {
  const branding = getBrandingConfig();
  const body = rows.length > 0
    ? rows.map((r, i) => `**#${i + 1}** <@${r.user_id}> — **${formatDuration(r.total_duration_ms)}** across \`${r.shift_count}\` shifts`).join('\n')
    : 'No completed staff shifts recorded in the last 7 days.';

  const container = createWvrpContainer({
    title: `${emojiPrefix('crown', '🏆')}${branding.brandName} — Staff of the Week Leaderboard`,
    subtitle: 'Top Performing Staff (Last 7 Days)',
    body,
    color: branding.colors.secondary,
    showTopBanner: true,
    showLogo: true,
  });

  return buildV2Payload({ containers: [container] });
}

export function buildStaffProfilePayload(profile) {
  const branding = getBrandingConfig();
  const rec = profile.record;
  const rbx = profile.roblox ? `${profile.roblox.roblox_username} (\`${profile.roblox.roblox_id}\`)` : '*Not Linked*';
  const container = createWvrpContainer({
    title: `${emojiPrefix('userCard', '🪪')}Staff Profile — WVRP Roster`,
    subtitle: `${branding.brandName} • Performance Tier: ${profile.performance.tier} (${profile.performance.score}/100)`,
    sections: [
      {
        text: [
          `**Staff Member:** <@${profile.userId}> (\`${profile.userId}\`)`,
          `**Rank / Status:** \`${rec?.rank_name || 'Staff'}\` • \`${(rec?.status || 'active').toUpperCase()}\` • Points: \`${rec?.points ?? 0}\``,
          `**Roblox Linked:** ${rbx}`,
          `**LOA Status:** ${profile.loas.onApprovedLoa ? 'Approved LOA Active' : 'Active Duty'}`,
        ].join('\n'),
      },
      {
        dividerBefore: true,
        text: [
          `### Activity & Contributions (${profile.shifts.windowDays}d Window)`,
          `• **Shifts Completed:** \`${profile.shifts.completedCount}\` (${profile.shifts.erlcVerifiedCount} ER:LC verified) — \`${formatDuration(profile.shifts.durationMs)}\``,
          `• **ER:LC Tracked Playtime:** \`${formatDuration((profile.playtime.erlc_seconds || 0) * 1000)}\``,
          `• **Tickets Claimed / Closed:** \`${profile.tickets.claimed}\` / \`${profile.tickets.closed}\``,
          `• **Recognitions / Feedback:** \`${profile.recognitions.count}\` commendations • Avg Rating: \`${profile.feedback.avgRating !== null ? `${profile.feedback.avgRating}/5` : 'No ratings'}\``,
          `• **Active Infractions / Total:** \`${profile.infractions.activeCount}\` active / \`${profile.infractions.total}\` total`,
          profile.inactivity.flaggedInactive ? `• **Inactivity Alert:** No recorded activity for \`${profile.inactivity.inactiveDays}\` day(s).` : null,
        ].filter(Boolean).join('\n'),
      },
    ],
    color: profile.performance.score >= 70 ? branding.colors.success : profile.performance.score < 40 ? branding.colors.danger : branding.colors.primary,
    showLogo: true,
  });
  return buildV2Payload({ containers: [container], ephemeral: true });
}

export function buildStaffHistoryPayload(targetId, profile) {
  const branding = getBrandingConfig();
  const infLines = profile.infractions.items.slice(0, 6).map((i) =>
    `• \`${i.case_code}\` **${capFirst(i.type)}**${i.revoked ? ' *(REVOKED)*' : ''} — ${i.reason} (${discordTimestamp(i.created_at, 'd')})`
  ).join('\n') || '*No infractions recorded.*';
  const promoLines = profile.promotions.items.slice(0, 6).map((p) =>
    `• \`${p.promo_code}\` **${p.action_type.toUpperCase()}** → **${p.new_rank}**${p.revoked ? ' *(REVOKED)*' : ''} — ${p.reason} (${discordTimestamp(p.created_at, 'd')})`
  ).join('\n') || '*No promotions/demotions recorded.*';
  const loaLines = profile.loas.items.slice(0, 4).map((l) =>
    `• \`${l.loa_code}\` **${l.status.toUpperCase()}** (${l.from_date} → ${l.until_date})`
  ).join('\n') || '*No LOA requests recorded.*';

  const container = createWvrpContainer({
    title: `${emojiPrefix('shield', '📜')}Staff Service History`,
    subtitle: `Member: <@${targetId}>`,
    sections: [
      { text: `### Disciplinary Records (${profile.infractions.total})\n${infLines}` },
      { dividerBefore: true, text: `### Promotions & Rank Changes (${profile.promotions.total})\n${promoLines}` },
      { dividerBefore: true, text: `### Leave of Absence Requests (${profile.loas.total})\n${loaLines}` },
    ],
    color: branding.colors.primary,
  });
  return buildV2Payload({ containers: [container], ephemeral: true });
}

export function buildStaffActivityPayload(profile) {
  const branding = getBrandingConfig();
  const shiftLines = profile.shifts.recent.slice(0, 8).map((s) =>
    `• **${s.department}** — ${s.ended_at ? formatDuration(s.duration_ms || 0) : 'Active Now'}${s.erlc_verified ? ' ✅ ER:LC Verified' : ''} (${discordTimestamp(s.started_at, 'R')})`
  ).join('\n') || '*No shifts logged in this window.*';

  const container = createWvrpContainer({
    title: `${emojiPrefix('clock', '⏱️')}Staff Activity Summary (${profile.shifts.windowDays} Days)`,
    subtitle: `Staff Member: <@${profile.userId}>`,
    body: [
      `• **Completed Shifts:** \`${profile.shifts.completedCount}\` (\`${formatDuration(profile.shifts.durationMs)}\`)`,
      `• **ER:LC Verified Shifts:** \`${profile.shifts.erlcVerifiedCount}\``,
      `• **Total Tracked Playtime:** \`${formatDuration((profile.playtime.total_seconds || 0) * 1000)}\``,
      `• **In-Game ER:LC Time:** \`${formatDuration((profile.playtime.erlc_seconds || 0) * 1000)}\``,
      `• **Last Active:** ${profile.inactivity.lastActiveAt ? discordTimestamp(profile.inactivity.lastActiveAt, 'R') : 'No activity recorded'}`,
    ].join('\n'),
    sections: [{ dividerBefore: true, text: `### Recent Shifts\n${shiftLines}` }],
    color: profile.inactivity.flaggedInactive ? branding.colors.warning : branding.colors.primary,
  });
  return buildV2Payload({ containers: [container], ephemeral: true });
}

export function buildStaffPerformancePayload(profile) {
  const branding = getBrandingConfig();
  const container = createWvrpContainer({
    title: `${emojiPrefix('crown', '📊')}Staff Performance Evaluation`,
    subtitle: `Holistic Score: ${profile.performance.score}/100 • Rating Tier: ${profile.performance.tier}`,
    body: [
      `**Target Staff:** <@${profile.userId}>`,
      `• **Shift Hours (${profile.shifts.windowDays}d):** \`${formatDuration(profile.shifts.durationMs)}\` across \`${profile.shifts.completedCount}\` shift(s)`,
      `• **Ticket Resolution:** \`${profile.tickets.claimed}\` claimed • \`${profile.tickets.closed}\` closed`,
      `• **Community Feedback:** ${profile.feedback.avgRating !== null ? `**${profile.feedback.avgRating}/5** (${profile.feedback.count} reviews)` : '*No ratings yet*'}`,
      `• **Recognitions Earned:** \`${profile.recognitions.count}\` (\`${profile.recognitions.totalPoints}\` pts)`,
      `• **Training Contributions:** \`${profile.training.hosted.length}\` hosted • \`${profile.training.attended.filter((t) => t.passed).length}\` passed`,
      `• **Standing Infractions:** \`${profile.infractions.activeCount}\` non-revoked`,
    ].join('\n'),
    color: profile.performance.score >= 70 ? branding.colors.success : branding.colors.warning,
  });
  return buildV2Payload({ containers: [container], ephemeral: true });
}

export function buildStaffAttendancePayload(targetId, logs) {
  const branding = getBrandingConfig();
  const body = logs.length > 0
    ? logs.slice(0, 15).map((l) => `• **${l.status.toUpperCase()}** (\`${l.source}\`)${l.notes ? ` — ${l.notes}` : ''} • ${discordTimestamp(l.created_at, 'R')}`).join('\n')
    : 'No attendance records logged for this staff member.';
  const container = createWvrpContainer({
    title: `${emojiPrefix('calendar', '🗓️')}Staff Attendance Log`,
    subtitle: `Staff Member: <@${targetId}>`,
    body,
    color: branding.colors.primary,
  });
  return buildV2Payload({ containers: [container], ephemeral: true });
}

export function buildStaffLeaderboardV2Payload(rows, periodLabel = 'Last 30 Days') {
  const branding = getBrandingConfig();
  const body = rows.length > 0
    ? rows.map((r, i) => `**#${i + 1}** <@${r.userId}> — Score \`${r.compositeScore}\` • Shifts: \`${r.shiftCount}\` (\`${formatDuration(r.totalDurationMs)}\`) • Tickets: \`${r.ticketsClaimed}\` • Recog Pts: \`${r.recogPoints}\``).join('\n')
    : 'No staff activity recorded for this leaderboard period.';
  const container = createWvrpContainer({
    title: `${emojiPrefix('crown', '🏆')}${branding.brandName} — Staff Leaderboard`,
    subtitle: periodLabel,
    body,
    color: branding.colors.secondary,
    showTopBanner: true,
    showLogo: true,
  });
  return buildV2Payload({ containers: [container] });
}

export function buildStaffNotesPayload(targetId, notes) {
  const branding = getBrandingConfig();
  const body = notes.length > 0
    ? notes.slice(0, 15).map((n) => `• **#${n.id}** by <@${n.author_id}> (${discordTimestamp(n.created_at, 'd')}):\n  > ${n.note}`).join('\n')
    : 'No private Management notes recorded for this staff member.';
  const container = createWvrpContainer({
    title: `${emojiPrefix('shield', '🔐')}Confidential Management Staff Notes`,
    subtitle: `Subject: <@${targetId}> • Management+ Only`,
    body,
    color: branding.colors.warning,
  });
  return buildV2Payload({ containers: [container], ephemeral: true });
}

export function buildStaffReportPayload(report) {
  const branding = getBrandingConfig();
  const topLines = report.topPerformers.length > 0
    ? report.topPerformers.map((p, i) => `**#${i + 1}** <@${p.userId}> — Score \`${p.compositeScore}\` (${formatDuration(p.totalDurationMs)})`).join('\n')
    : '*No shift data in period.*';

  const container = createWvrpContainer({
    title: `${emojiPrefix('shield', '📑')}${branding.brandName} — Management Staff Report (${report.days}d)`,
    subtitle: 'Executive Roster & Activity Overview',
    sections: [
      {
        text: [
          `• **Tracked Staff Roster:** \`${report.rosterCount}\``,
          `• **Completed Shifts (${report.days}d):** \`${report.totalShifts}\` (\`${report.verifiedShifts}\` ER:LC verified)`,
          `• **Total Staff Duty Hours:** \`${formatDuration(report.totalShiftDurationMs)}\``,
          `• **Infractions (${report.days}d):** \`${report.infractionsIssued}\` issued (\`${report.infractionsActive}\` active)`,
          `• **Promotions (${report.days}d):** \`${report.promotionsCount}\` • **Recognitions:** \`${report.recognitionsCount}\``,
          `• **Pending LOAs:** \`${report.pendingLoas}\``,
        ].join('\n'),
      },
      { dividerBefore: true, text: `### Top Performers\n${topLines}` },
    ],
    color: branding.colors.primary,
    showLogo: true,
  });
  return buildV2Payload({ containers: [container], ephemeral: true });
}

export function buildStaffRecognitionPayload(recog) {
  const branding = getBrandingConfig();
  const container = createWvrpContainer({
    title: `${emojiPrefix('crown', '🌟')}Staff Recognition — ${capFirst(recog.category)}`,
    subtitle: `${branding.brandName} • Code: ${recog.recognition_code}`,
    body: [
      `**Honoree:** <@${recog.target_user_id}>`,
      `**Recognized By:** <@${recog.issuer_id}>`,
      `**Points Awarded:** \`+${recog.points_awarded}\``,
      `**Commendation:** ${recog.message}`,
    ].join('\n'),
    color: branding.colors.success,
    showLogo: true,
  });
  return buildV2Payload({ containers: [container] });
}

export function buildStaffTrainingOverviewPayload(targetId, training) {
  const branding = getBrandingConfig();
  const hostedLines = training.hosted.slice(0, 6).map((t) =>
    `• **${t.title}** (\`${t.department_code}\`) — ${t.status.toUpperCase()} (${discordTimestamp(t.created_at, 'd')})`
  ).join('\n') || '*No trainings hosted.*';
  const attLines = training.attended.slice(0, 8).map((e) =>
    `• **${e.title}** (\`${e.department_code}\`) — **${e.passed ? 'PASSED' : 'FAILED'}**${e.score !== null ? ` (${e.score}%)` : ''}`
  ).join('\n') || '*No trainee evaluations recorded.*';

  const container = createWvrpContainer({
    title: `${emojiPrefix('rank', '🎓')}Staff Training Record`,
    subtitle: `Staff Member: <@${targetId}>`,
    sections: [
      { text: `### Sessions Hosted (${training.hosted.length})\n${hostedLines}` },
      { dividerBefore: true, text: `### Evaluations Attended (${training.attended.length})\n${attLines}` },
    ],
    color: branding.colors.primary,
  });
  return buildV2Payload({ containers: [container], ephemeral: true });
}
