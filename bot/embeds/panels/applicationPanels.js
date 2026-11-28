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
import { getConfig } from '../../config/index.js';
import { APPLICATION_DECISIONS } from '../../../shared/constants/index.js';
import { discordTimestamp, formatDuration, truncate } from '../../utils/formatters.js';
import { isValidHttpUrl } from '../../utils/validators.js';

export function buildApplicationLauncherPayload({ enabled = true, allowedTypes = ['staff', 'media', 'cet'], config = null } = {}) {
  const branding = getBrandingConfig();
  const cfg = getConfig();
  const portalUrl = `${cfg.portal.appUrl}/apply`;
  const allowedSet = new Set(allowedTypes);

  const container = new ContainerBuilder()
    .setAccentColor(enabled ? branding.colors.primary : branding.colors.danger);

  const topBanner = buildBannerGallery(branding.assets.topBannerUrl, `${branding.brandName} Applications`);
  if (topBanner) container.addMediaGalleryComponents(topBanner);

  const scheduleParts = [];
  if (config?.open_at) scheduleParts.push(`Opens: ${discordTimestamp(config.open_at, 'R')}`);
  if (config?.close_at) scheduleParts.push(`Closes: ${discordTimestamp(config.close_at, 'R')}`);
  if (config?.min_account_age_days) scheduleParts.push(`Min Account Age: ${config.min_account_age_days}d`);
  if (config?.cooldown_hours) scheduleParts.push(`Reapply Cooldown: ${config.cooldown_hours}h`);

  container.addTextDisplayComponents(
    new TextDisplayBuilder().setContent(
      `> Welcome to the **${branding.shortName} Application Hub**. In this channel you can find all of our applications to apply to work for ${branding.shortName}! Before applying ensure to read the rules and requirements.\n> Good luck to all applicants!` +
      (scheduleParts.length ? `\n-# ${scheduleParts.join(' • ')}` : '')
    )
  );

  container.addSeparatorComponents(new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Small));

  container.addTextDisplayComponents(
    new TextDisplayBuilder().setContent([
      `## ${emojiPrefix('check', '✅')}Rules & Requirements`,
      `> ${emojiPrefix('bullet', '•')}Must be over 13 years old. (${branding.shortName} will not require you to provide your age)`,
      `> ${emojiPrefix('bullet', '•')}Must answer in full detail and full sentences.`,
      `> ${emojiPrefix('bullet', '•')}The use of Artificial Intelligence or external help is **not** allowed.`,
      `> ${emojiPrefix('bullet', '•')}Must answer with good SPaG (Spelling and Grammar).`,
      `> ${emojiPrefix('bullet', '•')}Applicants should not ask for applications to be read.`,
      `> ${emojiPrefix('bullet', '•')}Must not have a bad history within ${branding.shortName} or any PRC server.`,
    ].join('\n'))
  );

  const mainButtons = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId('app:open_modal:staff')
      .setLabel('» Staff Application')
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(!enabled || !allowedSet.has('staff')),
    new ButtonBuilder()
      .setCustomId('app:open_modal:media')
      .setLabel('» Media Application')
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(!enabled || !allowedSet.has('media')),
    new ButtonBuilder()
      .setCustomId('app:open_modal:cet')
      .setLabel('» CET Application')
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(!enabled || !allowedSet.has('cet'))
  );
  container.addActionRowComponents(mainButtons);

  if (cfg.discord.clientSecret && isValidHttpUrl(portalUrl)) {
    container.addActionRowComponents(
      new ActionRowBuilder().addComponents(
        new ButtonBuilder()
          .setLabel('» WVRP OAuth Application Portal')
          .setStyle(ButtonStyle.Link)
          .setURL(portalUrl)
      )
    );
  }

  const bottomBanner = buildBannerGallery(branding.assets.bottomBannerUrl, `${branding.brandName} Footer Banner`);
  if (bottomBanner) container.addMediaGalleryComponents(bottomBanner);

  return buildV2Payload({ containers: [container] });
}

export function buildApplicationReviewPayload(app) {
  const branding = getBrandingConfig();
  const isFinalized = app.status !== APPLICATION_DECISIONS.PENDING && app.status !== APPLICATION_DECISIONS.INFO_REQUESTED;

  let saplingText = 'Unavailable (not checked)';
  if (app.sapling_status === 'completed' && typeof app.sapling_score === 'number') {
    const pct = Math.round(app.sapling_score * 100);
    saplingText = `**${pct}%** AI-likelihood indicator *(Sapling indicator only — not definitive proof)*`;
  } else if (app.sapling_status) {
    saplingText = `Status: \`${app.sapling_status}\` *(analysis could not be completed)*`;
  }

  const robloxDisplay = app.applicant_roblox_username
    ? `${app.applicant_roblox_username} (\`${app.applicant_roblox_id}\`)`
    : '*Not linked*';

  const typeLabel = app.app_type === 'media' || app.source === 'discord_modal_media'
    ? 'Media Application'
    : app.app_type === 'cet' || app.source === 'discord_modal_cet'
      ? 'CET Application'
      : 'Staff Application';

  const infoLines = [
    `## ${emojiPrefix('application', '📋')}${typeLabel} Review — ${app.application_code}`,
    `-# ${branding.brandName} • Confidential Reviewer Interface`,
    `**Application ID:** \`${app.application_code}\` (#${app.id})`,
    `**Applicant (Discord):** <@${app.applicant_discord_id}> (${app.applicant_discord_tag || app.applicant_discord_id})`,
    `**Applicant (Roblox):** ${robloxDisplay}`,
    `**Submission Source:** \`${app.source}\``,
    `**Submitted:** ${discordTimestamp(app.submitted_at, 'F')} (${discordTimestamp(app.submitted_at, 'R')})`,
    `${emojiPrefix('ai', '🤖')}**Sapling AI Check:** ${saplingText}`,
    `**Current Status:** \`${app.status.toUpperCase()}\`${app.pending_clarification ? ' *(Clarification Requested)*' : ''}`,
    `**Assigned Reviewer:** ${app.assigned_reviewer_id ? `<@${app.assigned_reviewer_id}>` : '*Unassigned*'}`,
  ];

  if (app.interview_at) {
    infoLines.push(`**Scheduled Interview:** ${discordTimestamp(app.interview_at, 'F')} (${discordTimestamp(app.interview_at, 'R')})`);
  }
  if (isFinalized) {
    infoLines.push(`**Reviewed By:** <@${app.decided_by}> (${discordTimestamp(app.decided_at, 'R')})`);
    if (app.decision_reason) infoLines.push(`**Decision Reason:** ${truncate(app.decision_reason, 350)}`);
  }
  if (app.dm_status === 'failed') {
    infoLines.push(`**DM Delivery Warning:** Applicant DMs disabled (${truncate(app.dm_error || 'Cannot DM user', 120)})`);
  }

  const answers = (app.answers || []).slice(0, 5);
  const qaLines = answers.length > 0
    ? answers.map((a, i) => `**Q${i + 1}. ${truncate(a.question_prompt, 110)}**\n> ${truncate(a.answer_text, 340)}`).join('\n\n')
    : '*No answers recorded.*';

  const row1 = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`app:accept:${app.id}`)
      .setLabel('Accept')
      .setStyle(ButtonStyle.Success)
      .setDisabled(isFinalized),
    new ButtonBuilder()
      .setCustomId(`app:accept_reason:${app.id}`)
      .setLabel('Accept with Reason')
      .setStyle(ButtonStyle.Success)
      .setDisabled(isFinalized),
    new ButtonBuilder()
      .setCustomId(`app:deny:${app.id}`)
      .setLabel('Deny')
      .setStyle(ButtonStyle.Danger)
      .setDisabled(isFinalized),
    new ButtonBuilder()
      .setCustomId(`app:deny_reason:${app.id}`)
      .setLabel('Deny with Reason')
      .setStyle(ButtonStyle.Danger)
      .setDisabled(isFinalized)
  );

  // 5 functional reviewer workflow controls in row2
  const row2 = new ActionRowBuilder().addComponents(
    new ButtonBuilder()
      .setCustomId(`app:request_info:${app.id}`)
      .setLabel('Request More Info')
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(isFinalized),
    new ButtonBuilder()
      .setCustomId(`app:assign_reviewer:${app.id}`)
      .setLabel(app.assigned_reviewer_id ? 'Claim / Reassign' : 'Assign Reviewer')
      .setStyle(ButtonStyle.Secondary)
      .setDisabled(isFinalized),
    new ButtonBuilder()
      .setCustomId(`app:view_submission:${app.id}`)
      .setLabel('View Submission')
      .setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId(`app:history:${app.id}`)
      .setLabel('History')
      .setStyle(ButtonStyle.Secondary),
    new ButtonBuilder()
      .setCustomId(`app:open_ticket:${app.id}`)
      .setLabel('Open Ticket with User')
      .setStyle(ButtonStyle.Primary)
  );

  let accent = branding.colors.primary;
  if (app.status === APPLICATION_DECISIONS.ACCEPTED) accent = branding.colors.success;
  if (app.status === APPLICATION_DECISIONS.DENIED) accent = branding.colors.danger;
  if (app.status === APPLICATION_DECISIONS.INFO_REQUESTED) accent = branding.colors.warning;

  const container = new ContainerBuilder().setAccentColor(accent);

  const topBanner = buildBannerGallery(branding.assets.topBannerUrl, `${branding.brandName} Application Review`);
  if (topBanner) container.addMediaGalleryComponents(topBanner);

  container.addTextDisplayComponents(new TextDisplayBuilder().setContent(infoLines.join('\n').slice(0, 3800)));
  container.addSeparatorComponents(new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Small));
  container.addTextDisplayComponents(new TextDisplayBuilder().setContent(truncate(`### Submitted Responses (${answers.length} Questions)\n${qaLines}`, 3800)));
  container.addSeparatorComponents(new SeparatorBuilder().setDivider(true).setSpacing(SeparatorSpacingSize.Small));
  container.addActionRowComponents(row1);
  container.addActionRowComponents(row2);

  const bottomBanner = buildBannerGallery(branding.assets.bottomBannerUrl, `${branding.brandName} Footer Banner`);
  if (bottomBanner) container.addMediaGalleryComponents(bottomBanner);

  return buildV2Payload({ containers: [container] });
}

export function buildApplicationDiscussionPayload(app) {
  const branding = getBrandingConfig();
  const container = createWvrpContainer({
    title: `Application Discussion — ${app.application_code}`,
    subtitle: `Track: ${(app.app_type || 'staff').toUpperCase()} • Applicant: <@${app.applicant_discord_id}>`,
    body: [
      `**Applicant:** <@${app.applicant_discord_id}> (${app.applicant_discord_tag || app.applicant_discord_id})`,
      `**Roblox:** ${app.applicant_roblox_username || '*Not linked*'}`,
      `**Submitted:** ${discordTimestamp(app.submitted_at, 'R')}`,
      '-# Reviewer discussion channel. Use `/applications note add` to record persistent internal notes.',
    ].join('\n'),
    color: branding.colors.primary,
  });
  return buildV2Payload({ containers: [container] });
}

export function buildSubmissionDetailsPayload(app) {
  const branding = getBrandingConfig();
  const answersText = (app.answers || []).map((a, idx) => (
    `**${idx + 1}. ${truncate(a.question_prompt, 140)}**\n${truncate(a.answer_text, 600)}`
  )).join('\n\n') || '*No answers recorded.*';

  const act = app.activity;
  const activityLines = act && act.tracking_supported
    ? [
        `**Completion Duration:** ${formatDuration(act.duration_ms || 0)}`,
        `**Page Exits / Returns:** ${act.page_exits} exits / ${act.page_returns} returns`,
        `**Typed vs Pasted:** ${act.typed_chars} typed chars • ${act.pasted_chars} pasted chars (${act.paste_events} paste events)`,
      ].join('\n')
    : (act?.notes || 'Submitted via Discord Modal — browser page exits and typing/pasting telemetry are not available in Discord modals.');

  const internalNotes = (app.notes || []).slice(0, 4).map((n) =>
    `• <@${n.author_id}> (${discordTimestamp(n.created_at, 'd')}): ${truncate(n.note, 140)}`
  ).join('\n');

  const sections = [
    {
      dividerBefore: true,
      text: `### Activity & Telemetry\n${activityLines}`,
    },
  ];
  if (internalNotes) {
    sections.push({
      dividerBefore: true,
      text: `### Internal Reviewer Notes\n${internalNotes}`,
    });
  }

  const container = createWvrpContainer({
    title: `Application Submission — ${app.application_code}`,
    subtitle: `Applicant: ${app.applicant_discord_tag || app.applicant_discord_id}`,
    body: truncate(answersText, 3000),
    sections,
    color: branding.colors.secondary,
  });

  return buildV2Payload({ containers: [container], ephemeral: true });
}

export function buildApplicationHistoryPayload(applicantId, historyRows) {
  const branding = getBrandingConfig();
  const lines = historyRows.length > 0
    ? historyRows.slice(0, 12).map((r) => (
        `• \`${r.application_code}\` — **${String(r.status).toUpperCase()}** • Submitted ${discordTimestamp(r.submitted_at, 'd')}` +
        (r.decided_by ? ` • Reviewer: <@${r.decided_by}>` : '') +
        (r.decision_reason ? `\n  ↳ *Reason:* ${truncate(r.decision_reason, 140)}` : '')
      )).join('\n')
    : 'No previous application history found for this user.';

  const container = createWvrpContainer({
    title: 'Applicant History',
    subtitle: `Discord User ID: ${applicantId}`,
    body: lines,
    color: branding.colors.primary,
  });

  return buildV2Payload({ containers: [container], ephemeral: true });
}

export function buildApplicantDmPayload({ application, status, reason = null, interview = null }) {
  const branding = getBrandingConfig();
  let title = `${branding.brandName} — Application Update`;
  let color = branding.colors.primary;
  let body = '';

  if (status === 'received') {
    title = `${branding.brandName} — Application Received`;
    body = `Thank you for applying to **${branding.brandName}**! Your application (\`${application.application_code}\`) has been received and queued for review by our Application Reviewers.`;
  } else if (status === APPLICATION_DECISIONS.ACCEPTED) {
    title = `${branding.brandName} — Application Accepted`;
    color = branding.colors.success;
    body = `Congratulations! Your application (\`${application.application_code}\`) for **${branding.brandName}** has been **ACCEPTED**.` +
      (reason ? `\n\n**Reviewer Message:** ${reason}` : '\n\nWelcome to the team! Watch for onboarding instructions in our server.');
  } else if (status === APPLICATION_DECISIONS.DENIED) {
    title = `${branding.brandName} — Application Denied`;
    color = branding.colors.danger;
    body = `Thank you for your interest in **${branding.brandName}**. Unfortunately, your application (\`${application.application_code}\`) was **DENIED** at this time.` +
      (reason ? `\n\n**Reason:** ${reason}` : '\n\nYou are welcome to gain more community experience and apply again in the future.');
  } else if (status === APPLICATION_DECISIONS.INFO_REQUESTED) {
    title = `${branding.brandName} — Additional Information Requested`;
    color = branding.colors.warning;
    body = `Our Application Reviewers requested clarification regarding your application (\`${application.application_code}\`).\n\n` +
      `**Reviewer Question:** ${reason || 'Please open a support ticket with our staff team to provide additional details.'}\n\n` +
      `Please reply via a **General Support** or **High Rank** ticket referencing \`${application.application_code}\`.`;
  } else if (status === 'interview_scheduled' && interview) {
    title = `${branding.brandName} — Recruitment Interview Scheduled`;
    color = branding.colors.secondary;
    body = [
      `Your application (\`${application.application_code}\`) has progressed to the **Interview Stage**!`,
      `• **Scheduled Time:** ${discordTimestamp(interview.scheduled_at, 'F')} (${discordTimestamp(interview.scheduled_at, 'R')})`,
      `• **Location / Channel:** ${interview.location || 'WVRP Interview Waiting VC'}`,
      interview.notes ? `• **Notes:** ${interview.notes}` : null,
      'Please arrive 5 minutes early. Open a ticket if you need to reschedule.',
    ].filter(Boolean).join('\n');
  } else {
    body = `Your application (\`${application.application_code}\`) status was updated to **${status}**.` +
      (reason ? `\n\n**Details:** ${reason}` : '');
  }

  const container = createWvrpContainer({
    title,
    body,
    color,
    showTopBanner: true,
    showBottomBanner: true,
    showLogo: true,
  });

  return buildV2Payload({ containers: [container] });
}

export function buildApplicationAnalyticsPayload(analytics) {
  const branding = getBrandingConfig();
  const typeLines = analytics.byType.map((t) => `• **${String(t.app_type).toUpperCase()}**: \`${t.cnt}\``).join('\n') || '*No submissions*';
  const revLines = analytics.topReviewers.map((r, i) => `**#${i + 1}** <@${r.reviewer_discord_id}> — \`${r.cnt}\` reviews`).join('\n') || '*No completed reviews*';
  const container = createWvrpContainer({
    title: `${emojiPrefix('application', '📊')}${branding.brandName} — Recruitment Analytics (${analytics.days}d)`,
    subtitle: 'Application Volume, Turnaround & Reviewer Metrics',
    sections: [
      {
        text: [
          `• **Total Applications:** \`${analytics.total}\``,
          `• **Pending / Clarification:** \`${analytics.pending}\` pending / \`${analytics.infoRequested}\` info requested`,
          `• **Accepted / Denied:** \`${analytics.accepted}\` accepted / \`${analytics.denied}\` denied`,
          `• **Acceptance Rate:** \`${analytics.acceptanceRate !== null ? `${analytics.acceptanceRate}%` : 'N/A'}\``,
          `• **Avg Review Turnaround:** \`${analytics.avgTurnaroundMs !== null ? formatDuration(analytics.avgTurnaroundMs) : 'N/A'}\``,
        ].join('\n'),
      },
      { dividerBefore: true, text: `### By Track\n${typeLines}` },
      { dividerBefore: true, text: `### Top Reviewers\n${revLines}` },
    ],
    color: branding.colors.primary,
    showLogo: true,
  });
  return buildV2Payload({ containers: [container], ephemeral: true });
}

export function buildApplicationListPayload(apps, filterLabel = 'Recent Applications') {
  const branding = getBrandingConfig();
  const body = apps.length > 0
    ? apps.map((a) => `• \`${a.application_code}\` (**${String(a.app_type || 'staff').toUpperCase()}**) — \`${a.status.toUpperCase()}\` • <@${a.applicant_discord_id}>${a.assigned_reviewer_id ? ` • Rev: <@${a.assigned_reviewer_id}>` : ''} (${discordTimestamp(a.submitted_at, 'R')})`).join('\n')
    : 'No applications match the selected filter.';
  const container = createWvrpContainer({
    title: `${emojiPrefix('application', '📋')}WVRP Applications Queue`,
    subtitle: filterLabel,
    body: truncate(body, 3600),
    color: branding.colors.primary,
  });
  return buildV2Payload({ containers: [container], ephemeral: true });
}

export function buildApplicationNotesPayload(app, notes) {
  const branding = getBrandingConfig();
  const body = notes.length > 0
    ? notes.slice(0, 15).map((n) => `• <@${n.author_id}> (${discordTimestamp(n.created_at, 'd')}): ${n.note}`).join('\n')
    : 'No internal reviewer notes recorded for this application.';
  const container = createWvrpContainer({
    title: `Internal Reviewer Notes — ${app.application_code}`,
    subtitle: 'Confidential • Reviewer+ Only (Never sent to applicant)',
    body: truncate(body, 3600),
    color: branding.colors.warning,
  });
  return buildV2Payload({ containers: [container], ephemeral: true });
}
